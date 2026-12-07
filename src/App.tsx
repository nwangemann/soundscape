import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Analysis } from '@/core/analysis.ts';
import { explain, type ExplanationSpan } from '@/core/explain.ts';
import { correctedAnalysis, correctionsReducer } from '@/ui/corrections.ts';
import { describeError, rejectFile, scoreFormat, stageLabel } from '@/ui/files.ts';
import { SAMPLE, sampleUrl } from '@/ui/sample.ts';
import { ChordTimeline, type ChordTimelineHandle } from '@/ui/ChordTimeline.tsx';
import { createPlayer } from '@/ui/player.ts';
import { createPracticeAudio } from '@/ui/practice/engine.ts';
import { CircleOfFifths } from '@/ui/CircleOfFifths.tsx';
import { ExplanationPanel } from '@/ui/ExplanationPanel.tsx';
import { ChordChart } from '@/ui/ChordChart.tsx';
import { ExportActions } from '@/ui/ExportActions.tsx';
import { ResultsHeader } from '@/ui/ResultsHeader.tsx';
import { Upload } from '@/ui/Upload.tsx';
import { Backdrop } from '@/ui/backdrops/Backdrop.tsx';
import { BackdropPicker } from '@/ui/backdrops/BackdropPicker.tsx';
import { loadBackdrop, saveBackdrop, type BackdropId } from '@/ui/backdrops/choice.ts';
import { analyzeFile, type ProgressStage } from '@/worker/client.ts';
import { detectMelody, type MelodyResult } from '@/worker/melody.ts';
import { melodyLine } from '@/core/melody.ts';
import type { MelodyLaneState } from '@/ui/MelodyLane.tsx';

type State =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'working';
      readonly name: string;
      readonly stage: ProgressStage;
      readonly fraction: number;
    }
  | {
      readonly kind: 'done';
      readonly name: string;
      /** Local object URL of the file, for playback; revoked when the next file comes in. */
      readonly audioUrl: string;
      readonly analysis: Analysis;
      readonly seconds: number;
      /** Loudness outline of the audio, drawn behind the page. */
      readonly envelope: Float32Array;
      /** Detected notes, filled in after the chords are shown (ADR 0023), for the melody lane. */
      readonly melody?: MelodyState;
    }
  | { readonly kind: 'error'; readonly message: string };

/** The melody runs as a second stage after the chord result. */
type MelodyState =
  | { readonly kind: 'working'; readonly fraction: number }
  | MelodyResult
  | { readonly kind: 'error'; readonly message: string };

export function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const audioUrl = useRef<string>(undefined);
  const [backdrop, setBackdrop] = useState<BackdropId>(() => loadBackdrop(storage()));
  function chooseBackdrop(next: BackdropId) {
    setBackdrop(next);
    saveBackdrop(storage(), next);
  }

  async function onFile(file: File) {
    const rejection = rejectFile(file);
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current = undefined;
    if (rejection) {
      setState({ kind: 'error', message: rejection });
      return;
    }
    let stage: ProgressStage = scoreFormat(file) ? 'reading' : 'decoding';
    setState({ kind: 'working', name: file.name, stage, fraction: 0 });
    try {
      const result = await analyzeFile(file, (next, fraction) => {
        stage = next;
        setState({ kind: 'working', name: file.name, stage: next, fraction });
      });
      // A score file plays as its notes rendered by the worker; audio plays as it is.
      audioUrl.current = URL.createObjectURL(result.audio ?? file);
      setState({
        kind: 'done',
        name: file.name,
        audioUrl: audioUrl.current,
        analysis: result.analysis,
        seconds: result.seconds,
        envelope: result.envelope,
        ...(result.melodyAudio && { melody: { kind: 'working', fraction: 0 } }),
      });
      if (result.melodyAudio) void runMelody(result.melodyAudio, audioUrl.current);
    } catch (error) {
      setState({ kind: 'error', message: describeError(error, file, stage) });
    }
  }

  /** Detect the notes after the chords are shown; a newer file in the meantime wins. */
  async function runMelody(samples: Float32Array, url: string) {
    const update = (melody: MelodyState) =>
      setState((current) =>
        current.kind === 'done' && current.audioUrl === url ? { ...current, melody } : current,
      );
    try {
      update(await detectMelody(samples, (fraction) => update({ kind: 'working', fraction })));
    } catch (error) {
      update({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }

  /** Fetch the bundled sample from the app's own origin and analyse it like a dropped file. */
  async function onSample() {
    setState({ kind: 'working', name: SAMPLE.fileName, stage: 'decoding', fraction: 0 });
    try {
      const response = await fetch(sampleUrl(import.meta.env.BASE_URL));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      await onFile(new File([blob], SAMPLE.fileName, { type: SAMPLE.type }));
    } catch {
      setState({
        kind: 'error',
        message: "The sample couldn't be loaded. Try reloading the page.",
      });
    }
  }

  return (
    <>
      <Backdrop choice={backdrop} envelope={state.kind === 'done' ? state.envelope : undefined} />
      <Upload
        onFile={(file) => void onFile(file)}
        onSample={() => void onSample()}
        busy={state.kind === 'working'}
      >
        {state.kind === 'working' && (
          <div className="progress">
            <progress aria-label="Progress" max={1} value={state.fraction} />
            <p>
              {state.name}: {stageLabel(state.stage)}… {Math.round(state.fraction * 100)}%
            </p>
          </div>
        )}
        {state.kind === 'done' && (
          <Results
            key={state.audioUrl}
            name={state.name}
            audioUrl={state.audioUrl}
            analysis={state.analysis}
            seconds={state.seconds}
            melody={state.melody}
          />
        )}
        {state.kind === 'error' && <p role="alert">{state.message}</p>}
      </Upload>
      <BackdropPicker choice={backdrop} onChange={chooseBackdrop} />
    </>
  );
}

/** The page's `localStorage`, or nothing where reading it throws (some privacy settings). */
function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

interface ResultsProps {
  readonly name: string;
  readonly audioUrl: string;
  readonly analysis: Analysis;
  readonly seconds: number;
  readonly melody?: MelodyState | undefined;
}

/** The lane's view of the melody: detected notes become one line (`melodyLine`). */
function melodyLane(melody: MelodyState | undefined): MelodyLaneState | undefined {
  if (!melody) return undefined;
  return melody.kind === 'notes' ? { kind: 'notes', line: melodyLine(melody.notes) } : melody;
}

/**
 * One file's results. It holds the listener's chord corrections, so a new file (a new `key`)
 * starts with none; numerals, cadences and the explanations are recomputed from the corrected
 * chords here, on the main thread, without analysing the audio again. Showing an explanation
 * seeks the timeline to its chord and highlights the chords it is about; a key on the timeline's
 * key strip shows its explanation the same way. It also creates the player store
 * (`createPlayer`) that the timeline and the practice bar share, and the click track
 * (`createPracticeAudio`), whose audio context it closes when it goes.
 */
function Results({ name, audioUrl, analysis, seconds, melody }: ResultsProps) {
  const lane = useMemo(() => melodyLane(melody), [melody]);
  const [edits, correct] = useReducer(correctionsReducer, []);
  const corrected = useMemo(() => correctedAnalysis(analysis, edits), [analysis, edits]);
  const explanations = useMemo(() => explain(corrected), [corrected]);
  const timeline = useRef<ChordTimelineHandle>(null);
  const [player] = useState(() => createPlayer());
  const [practice] = useState(() => createPracticeAudio(player));
  useEffect(() => () => practice.dispose(), [practice]);
  const [shown, setShown] = useState<{ id: string; span: ExplanationSpan }>();
  function show(id: string, span: ExplanationSpan) {
    setShown({ id, span });
    timeline.current?.show(span.start, span.chordIndex);
  }
  function showById(id: string) {
    const span = explanations.find((e) => e.id === id)?.at[0];
    if (span) show(id, span);
  }
  return (
    <>
      <ResultsHeader
        fileName={name}
        analysis={corrected}
        seconds={seconds}
        onCorrect={correct}
        tapTime={() => (player.getSnapshot().playing ? player.now() : undefined)}
      />
      <ExportActions fileName={name} analysis={corrected} />
      <ChordTimeline
        audioUrl={audioUrl}
        player={player}
        practice={practice}
        analysis={corrected}
        detected={analysis.chords ?? []}
        edits={edits.length}
        onCorrect={correct}
        highlight={shown?.span}
        shownExplanation={shown?.id}
        onShowExplanation={showById}
        melody={lane}
        ref={timeline}
      />
      <div className="results-study">
        <CircleOfFifths analysis={corrected} player={player} />
        <ExplanationPanel explanations={explanations} shown={shown} onShow={show} player={player} />
      </div>
      <ChordChart fileName={name} analysis={corrected} />
    </>
  );
}
