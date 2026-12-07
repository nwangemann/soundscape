import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import type { Analysis, ChordEstimate } from '@/core/analysis.ts';
import { isLowConfidence } from '@/core/confidence.ts';
import { ChordEditor } from './ChordEditor.tsx';
import { chordConfidenceText, UNSURE_CHORDS_HINT } from './confidence.ts';
import { editSummary, type CorrectionAction } from './corrections.ts';
import { loopOfChords, loopOfSection, sectionName } from './loop.ts';
import { MELODY_NOTE, MelodyLane, type MelodyLaneState } from './MelodyLane.tsx';
import { spaceTogglesPlay, type Player } from './player.ts';
import { PracticeBar } from './PracticeBar.tsx';
import type { PracticeAudio } from './practice/engine.ts';
import {
  barLines,
  blockIndexAt,
  cadenceMarks,
  editorChordName,
  editorRootNames,
  focusMove,
  formatClock,
  layoutBlocks,
  keyBands,
  sectionBands,
  timelineLength,
} from './timeline.ts';
import { usePlayer } from './usePlayer.ts';

/** Timeline scale: wide enough for a chord name in a one-beat block at most tempos. */
const PIXELS_PER_SECOND = 48;
/** Distinct section colours in the stylesheet; later labels reuse them in turn. */
const SECTION_COLOURS = 6;
const NO_CHORDS: readonly ChordEstimate[] = [];
/** Seconds; well under a video frame, so the highlight never visibly leads the music. */
const SEEK_SLACK = 0.005;

interface ChordTimelineProps {
  /** Local object URL of the analysed file; the audio is played from it and never uploaded. */
  readonly audioUrl: string;
  /** The player's state; the timeline attaches the `<audio>` element to it. */
  readonly player: Player;
  /** The click track; the `<audio>` element is attached to it too. */
  readonly practice: PracticeAudio;
  /** The analysis with the listener's corrections applied. */
  readonly analysis: Analysis;
  /** The chords as detected, before any correction. */
  readonly detected: readonly ChordEstimate[];
  /** How many corrections can be undone. */
  readonly edits: number;
  readonly onCorrect: (action: CorrectionAction) => void;
  /** A time range to highlight, such as the chords an explanation is about. */
  readonly highlight?: { readonly start: number; readonly end: number } | undefined;
  /** The explanation shown, so the key band it is about is marked. */
  readonly shownExplanation?: string | undefined;
  /** Show the key or key-change explanation with this id (from a key band). */
  readonly onShowExplanation?: (id: string) => void;
  /** The melody lane under the chords; absent for score files. */
  readonly melody?: MelodyLaneState | undefined;
  readonly ref?: Ref<ChordTimelineHandle>;
}

/** What the rest of the page can ask of the timeline. */
export interface ChordTimelineHandle {
  /** Seek to `start` and scroll chord `chordIndex` (when given) into view. */
  show(start: number, chordIndex?: number): void;
}

/** Whether a block overlaps a range by more than a rounding error. */
const overlaps = (block: { start: number; end: number }, range: { start: number; end: number }) =>
  block.start < range.end - 1e-6 && block.end > range.start + 1e-6;

const percent = (share: number) => `${(share * 100).toFixed(4)}%`;

/**
 * The recording's player and its chords on a horizontal timeline: each block as wide as the
 * chord lasts, its Roman numeral beneath, cadences flagged where they arrive. A playhead follows
 * playback, the sounding chord is highlighted, and clicking a chord seeks to its start. Blocks
 * are shaded by confidence: uncertain chords are faded with a dashed outline, and a line under
 * the timeline says what that means.
 *
 * Clicking a chord also selects it and opens a small editor under the timeline to change it;
 * corrected chords are drawn solid with a marker. The chord list is one tab stop: the arrow keys,
 * Home and End move between chords, Enter or Space selects one.
 *
 * Shift+click on a chord (or Shift+Enter) loops from the selected chord through that one, or that
 * chord alone when none is selected; the loop is snapped to the bars and shown as a tinted range
 * across the track. Escape clears it when no editor is open.
 *
 * Above the chords, a strip shows the sections of the form as labelled bands ("A", "B", "A"),
 * one colour per label so repeats match; clicking one seeks to its start, and a button beside it
 * (shown on hover and focus) loops it. When the key changes,
 * a strip above that shows the keys over time, each change labelled by how it relates to the key
 * before ("dominant", "relative minor"); clicking a key shows its explanation.
 *
 * Under the chords, for audio, a melody lane shows the detected melody line (see `MelodyLane`).
 *
 * The `<audio>` element is attached to `player`, the store the playhead and the practice bar
 * under the player read. Space anywhere on the timeline toggles play, except where a button or
 * form field uses Space itself.
 *
 * An explanation can ask it (through `ref`) to seek to a chord, and passes the range it is about
 * as `highlight`: those chords get an outline until another explanation is shown.
 */
export function ChordTimeline({
  audioUrl,
  player,
  practice,
  analysis,
  detected,
  edits,
  onCorrect,
  highlight,
  shownExplanation,
  onShowExplanation,
  melody,
  ref,
}: ChordTimelineProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const { time, duration, playing, loop } = usePlayer(player);
  // Stable, so React attaches the element once rather than on every render.
  const attach = useCallback(
    (element: HTMLAudioElement | null) => {
      if (!element) return undefined;
      const detachPlayer = player.attach(element);
      const detachPractice = practice.attach(element);
      return () => {
        detachPractice();
        detachPlayer();
      };
    },
    [player, practice],
  );
  // The click and the chord backing follow the bars and chords as corrected.
  useEffect(
    () =>
      practice.setMusic({
        beats: analysis.beats ?? [],
        downbeats: analysis.downbeats,
        chords: analysis.chords ?? NO_CHORDS,
        beatsPerBar: analysis.beatsPerBar,
      }),
    [practice, analysis.beats, analysis.downbeats, analysis.chords, analysis.beatsPerBar],
  );
  const [selected, setSelected] = useState<number>();
  const [focused, setFocused] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const chords = analysis.chords ?? NO_CHORDS;
  const length = timelineLength(chords, duration);
  const blocks = useMemo(
    () => layoutBlocks(chords, analysis.numerals ?? [], length, analysis.keys),
    [chords, analysis.numerals, length, analysis.keys],
  );
  const marks = useMemo(
    () => cadenceMarks(analysis.cadences ?? [], length),
    [analysis.cadences, length],
  );
  const sections = useMemo(
    () => sectionBands(analysis.sections ?? [], length),
    [analysis.sections, length],
  );
  // A seek lands a hair before the time asked for (the browser rounds currentTime), so look a few
  // milliseconds ahead or the chord before the clicked one would read as sounding.
  const current = blockIndexAt(blocks, time + SEEK_SLACK);
  const currentSection = blockIndexAt(sections, time + SEEK_SLACK);
  const keys = useMemo(() => keyBands(analysis.keys ?? [], length), [analysis.keys, length]);
  const bars = useMemo(() => barLines(analysis.downbeats, length), [analysis.downbeats, length]);
  // One key needs no map: the header names it.
  const showKeys = keys.length > 1;
  const currentKey = blockIndexAt(keys, time + SEEK_SLACK);
  const anyUnsure = blocks.some((block) => block.level === 'low');

  // Keep the playhead in view while playing; leave the scroll alone when paused.
  useEffect(() => {
    const view = scroller.current;
    if (!playing || !view || !(length > 0)) return;
    const x = (time / length) * view.scrollWidth;
    if (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth * 0.9) {
      view.scrollLeft = x - view.clientWidth * 0.25;
    }
  }, [playing, time, length]);

  function seek(seconds: number) {
    player.seek(seconds);
  }

  function loopChords(index: number) {
    player.setLoop(loopOfChords(blocks, selected ?? index, index, analysis.downbeats));
  }

  // Escape clears the loop from anywhere on the page, unless an editor is open: the editors
  // close on Escape themselves (and mark the event handled when focus is inside them).
  useEffect(() => {
    if (!loop) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (selected !== undefined || document.querySelector('form.key-editor')) return;
      player.setLoop(undefined);
    };
    document.addEventListener('keydown', clear);
    return () => document.removeEventListener('keydown', clear);
  }, [loop, player, selected]);

  useImperativeHandle(ref, () => ({
    show(start, chordIndex) {
      seek(start);
      if (chordIndex === undefined) return;
      setFocused(chordIndex);
      buttons.current[chordIndex]?.scrollIntoView({ block: 'nearest', inline: 'center' });
    },
  }));

  function moveFocus(index: number) {
    setFocused(index);
    buttons.current[index]?.focus();
  }

  function closeEditor() {
    if (selected !== undefined) moveFocus(selected);
    setSelected(undefined);
  }

  const selectedBlock = selected === undefined ? undefined : blocks[selected];
  const selectedChord = selected === undefined ? undefined : chords[selected];
  const editorTime = selectedBlock ? (selectedBlock.start + selectedBlock.end) / 2 : 0;
  const summary =
    selectedBlock && selected !== undefined
      ? editSummary(
          selectedBlock,
          formatClock(selectedBlock.start),
          editorChordName(detected[selected]?.chord ?? null, analysis.keys, editorTime),
        )
      : '';

  return (
    <section
      className="timeline"
      aria-label="Chord timeline"
      // Focusable by click (not by Tab), so Space works after clicking the track.
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== ' ' || event.repeat || event.defaultPrevented) return;
        if (!(event.target instanceof HTMLElement) || !spaceTogglesPlay(event.target.tagName)) {
          return;
        }
        event.preventDefault();
        practice.toggle();
      }}
    >
      <audio ref={attach} src={audioUrl} controls preload="metadata" aria-label="Playback" />
      <PracticeBar
        player={player}
        practice={practice}
        length={length}
        hasBeats={(analysis.beats?.length ?? 0) > 0}
        hasChords={(analysis.chords ?? NO_CHORDS).some((c) => c.chord)}
      />
      {blocks.length === 0 ? (
        <p className="timeline-empty">No chords were found in this recording.</p>
      ) : (
        <>
          <div className="timeline-scroll" ref={scroller}>
            <div
              className="timeline-track"
              data-keys={showKeys || undefined}
              data-sections={sections.length > 0 || undefined}
              data-melody={melody ? true : undefined}
              style={{ width: `max(100%, ${Math.ceil(length * PIXELS_PER_SECOND)}px)` }}
            >
              {showKeys && (
                <ol className="timeline-keys" aria-label="Keys">
                  {keys.map((band, index) => (
                    <li
                      key={band.start}
                      style={{ left: percent(band.left), width: percent(band.width) }}
                    >
                      <button
                        type="button"
                        className="key-band"
                        data-tentative={band.tentative || undefined}
                        data-source={band.userSet ? 'user' : undefined}
                        aria-current={index === currentKey || undefined}
                        aria-pressed={shownExplanation === band.explanationId}
                        aria-label={band.description}
                        title={band.description}
                        onClick={() =>
                          onShowExplanation
                            ? onShowExplanation(band.explanationId)
                            : seek(band.start)
                        }
                      >
                        {band.name}
                        {band.relation && (
                          <span className="key-relation" aria-hidden="true">
                            {band.relation}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {sections.length > 0 && (
                <ol className="timeline-sections" aria-label="Sections">
                  {sections.map((band, index) => (
                    <li
                      key={band.start}
                      style={{ left: percent(band.left), width: percent(band.width) }}
                    >
                      <button
                        type="button"
                        className="section"
                        data-colour={band.colour % SECTION_COLOURS}
                        aria-current={index === currentSection || undefined}
                        aria-label={band.description}
                        title={band.description}
                        onClick={() => seek(band.start)}
                      >
                        {band.label}
                        {band.occurrence > 1 && (
                          <span className="section-repeat" aria-hidden="true">
                            {band.occurrence}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        className="section-loop"
                        aria-label={`Loop section ${sectionName(band)}`}
                        title={`Loop section ${sectionName(band)}`}
                        onClick={() => player.setLoop(loopOfSection(band, analysis.downbeats))}
                      >
                        <span aria-hidden="true">⟲</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              <ol className="timeline-cadences" aria-label="Cadences">
                {marks.map((mark) => (
                  <li
                    key={mark.time}
                    className="cadence"
                    data-type={mark.type}
                    style={{ left: percent(mark.left) }}
                    title={`${mark.label} at ${formatClock(mark.time)}`}
                    aria-label={`${mark.label} at ${formatClock(mark.time)}`}
                  >
                    {mark.type}
                  </li>
                ))}
              </ol>
              <ol className="timeline-chords" aria-label="Chords">
                {blocks.map((block, index) => {
                  const sureness = block.userSet ? 'set by you' : chordConfidenceText(block.level);
                  return (
                    <li
                      key={block.start}
                      style={{ left: percent(block.left), width: percent(block.width) }}
                    >
                      <button
                        ref={(element) => {
                          buttons.current[index] = element;
                        }}
                        type="button"
                        className="chord"
                        data-function={block.function}
                        data-confidence={block.level}
                        data-source={block.userSet ? 'user' : 'detected'}
                        data-continues={block.continues}
                        data-linked={(highlight && overlaps(block, highlight)) || undefined}
                        aria-current={index === current || undefined}
                        aria-pressed={index === selected}
                        tabIndex={index === Math.min(focused, blocks.length - 1) ? 0 : -1}
                        title={`${block.name}${block.numeral ? ` (${block.numeral})` : ''}${block.continues ? ' (held)' : ''} at ${formatClock(block.start)}${sureness ? ` · ${sureness}` : ''}`}
                        onClick={(event) => {
                          setFocused(index);
                          if (event.shiftKey) {
                            loopChords(index);
                            return;
                          }
                          seek(block.start);
                          setSelected(index);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && event.shiftKey) {
                            event.preventDefault();
                            setFocused(index);
                            loopChords(index);
                            return;
                          }
                          const next = focusMove(event.key, index, blocks.length);
                          if (next === undefined) return;
                          event.preventDefault();
                          moveFocus(next);
                        }}
                      >
                        <span className="chord-name">{block.name}</span>
                        <span className="chord-numeral">{block.numeral ?? ' '}</span>
                        {block.continues && <span className="visually-hidden">(held)</span>}
                        {block.userSet && <span className="visually-hidden">(set by you)</span>}
                        {block.level === 'low' && (
                          <span className="visually-hidden">(uncertain)</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
              {bars.length > 0 && (
                <div
                  className="timeline-bars"
                  aria-hidden="true"
                  data-guess={isLowConfidence(analysis.barConfidence) || undefined}
                >
                  {bars.map((bar) => (
                    <span
                      key={bar.number}
                      className="bar-line"
                      data-bar={bar.number}
                      style={{ left: percent(bar.left) }}
                    />
                  ))}
                </div>
              )}
              {loop && length > 0 && (
                <div
                  className="timeline-loop"
                  aria-hidden="true"
                  data-start={loop.start}
                  data-end={loop.end}
                  style={{
                    left: percent(Math.min(loop.start / length, 1)),
                    width: percent(Math.max(0, Math.min(loop.end, length) - loop.start) / length),
                  }}
                />
              )}
              {melody && (
                <MelodyLane
                  state={melody}
                  length={length}
                  time={time + SEEK_SLACK}
                  keys={analysis.keys}
                  onSeek={seek}
                />
              )}
              <div
                className="playhead"
                aria-hidden="true"
                style={{ left: percent(length > 0 ? Math.min(time / length, 1) : 0) }}
              />
            </div>
          </div>
          <div className="timeline-hint">
            <p>
              Click a chord to jump to it and change it
              {sections.length > 0 ? ', or a section to jump to it' : ''}; Shift+click a chord to
              loop up to it
              {showKeys ? '; click a key to read about it' : ''}
              {melody?.kind === 'notes' && melody.line.length > 0
                ? '; click the melody to jump there'
                : ''}
              .
            </p>
            {edits > 0 && (
              <button type="button" onClick={() => onCorrect({ kind: 'undo' })}>
                Undo last change
              </button>
            )}
          </div>
          {anyUnsure && <p className="timeline-legend">{UNSURE_CHORDS_HINT}</p>}
          {melody && <p className="timeline-legend">{MELODY_NOTE}</p>}
          <p className="chord-editor-summary" aria-live="polite">
            {summary}
          </p>
          {selectedBlock && selected !== undefined && (
            <ChordEditor
              key={selected}
              block={selectedBlock}
              chord={selectedChord?.chord ?? null}
              rootNames={editorRootNames(analysis.keys, editorTime)}
              onApply={(chord) => onCorrect({ kind: 'set', index: selected, chord })}
              onReset={() => onCorrect({ kind: 'reset', index: selected })}
              onBarStart={
                analysis.beats && analysis.beats.length > 0
                  ? () =>
                      onCorrect({
                        kind: 'setBars',
                        beatsPerBar: analysis.beatsPerBar ?? 4,
                        anchor: selectedBlock.start,
                      })
                  : undefined
              }
              onClose={closeEditor}
            />
          )}
        </>
      )}
    </section>
  );
}
