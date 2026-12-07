import { useState } from 'react';
import { MIN_TAPS, tapGrid } from '@/core/correction.ts';
import { SegmentedControl } from './SegmentedControl.tsx';

interface MeterEditorProps {
  /** Beats in a bar as it stands now (corrected or detected). */
  readonly beatsPerBar: number;
  /** Whether the listener has set the bars or rescaled the beat. */
  readonly userSet: boolean;
  /** Set the beats in a bar, keeping where the first bar starts. */
  readonly onApply: (beatsPerBar: number) => void;
  /** Halve or double the beat. */
  readonly onRescale: (scale: 'half' | 'double') => void;
  /** Media time now while the song plays, else undefined: when a tap falls. */
  readonly tapTime: () => number | undefined;
  /** Lay the beats on the grid of these taps (media times), once enough agree. */
  readonly onTaps: (taps: readonly number[]) => void;
  /** Put the detected beats and bars back. */
  readonly onReset: () => void;
  readonly onClose: () => void;
}

/** The meters the editor offers. */
const METERS = [2, 3, 4, 6] as const;
/** Media seconds without a tap (or a jump back) after which the next tap starts a new run. */
const TAP_RESET_SECONDS = 2;

/** What the tap line says: how many more taps, or the tapped tempo. */
function tapStatus(taps: readonly number[], idle: boolean): string {
  if (idle) return 'Play the song, then tap along with the beat.';
  if (taps.length === 0) return 'Tap along with the beat while the song plays.';
  const grid = tapGrid(taps);
  if (grid) return `Tapped ${Math.round(60 / grid.period)} BPM from ${grid.kept} taps.`;
  return `Keep tapping: ${taps.length} of ${MIN_TAPS}.`;
}

/**
 * A small form under the header to fix the bars: beats in a bar, buttons that halve or double
 * the beat when the tracker locked onto twice or half the felt pulse, and "Tap" to tap the beat
 * along with the song (ADR 0030): from the fourth tap that agrees, the beats follow the taps, and
 * a run of taps is one undo step. A tap lands on pointer down (or Enter, Space and assistive
 * clicks), at the song's media time, so it works at any speed. Bar lines and the chord chart
 * follow at once. Escape closes it.
 */
export function MeterEditor({
  beatsPerBar,
  userSet,
  onApply,
  onRescale,
  tapTime,
  onTaps,
  onReset,
  onClose,
}: MeterEditorProps) {
  const [meter, setMeter] = useState(beatsPerBar);
  const [taps, setTaps] = useState<readonly number[]>([]);
  const [idle, setIdle] = useState(false);
  function tap() {
    const time = tapTime();
    setIdle(time === undefined);
    if (time === undefined) return;
    const last = taps.at(-1);
    const fresh = last === undefined || time < last || time - last > TAP_RESET_SECONDS;
    const next = fresh ? [time] : [...taps, time];
    setTaps(next);
    if (tapGrid(next)) onTaps(next);
  }
  const offered: number[] = [...METERS];
  if (!offered.includes(beatsPerBar)) {
    offered.push(beatsPerBar);
    offered.sort((a, b) => a - b);
  }
  return (
    <form
      className="key-editor meter-editor"
      aria-label="Edit meter"
      onSubmit={(event) => {
        event.preventDefault();
        onApply(meter);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <fieldset>
        <legend>Bars</legend>
        <SegmentedControl
          label="Beats per bar"
          options={offered}
          value={meter}
          onChange={setMeter}
        />
        <button type="button" onClick={() => onRescale('half')}>
          Half-time
        </button>
        <button type="button" onClick={() => onRescale('double')}>
          Double-time
        </button>
      </fieldset>
      <div className="meter-tap">
        <button
          type="button"
          onPointerDown={(event) => {
            if (event.button === 0) tap();
          }}
          // Keyboard and assistive clicks have no pointer down; a pointer click already tapped.
          onClick={(event) => {
            if (event.detail === 0) tap();
          }}
        >
          Tap
        </button>
        <p className="results-note" aria-live="polite">
          {tapStatus(taps, idle)}
        </p>
      </div>
      <div className="key-editor-actions">
        <button type="submit">Apply</button>
        <button type="button" disabled={!userSet} onClick={onReset}>
          Reset to detected
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
}
