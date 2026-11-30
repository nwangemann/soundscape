import { useState } from 'react';
import type { Analysis } from '@/core/analysis.ts';
import { keyName } from '@/core/mode.ts';
import { analyzeFile, type ProgressStage } from '@/worker/client.ts';

type State =
  | { readonly kind: 'idle' }
  | { readonly kind: 'working'; readonly stage: ProgressStage; readonly fraction: number }
  | { readonly kind: 'done'; readonly analysis: Analysis; readonly seconds: number }
  | { readonly kind: 'error'; readonly message: string };

/** The key that covers the most time. */
function mainKey(analysis: Analysis): string | undefined {
  const longest = analysis.keys?.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  return longest && keyName(longest);
}

export function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function onFile(file: File | undefined) {
    if (!file) return;
    setState({ kind: 'working', stage: 'decoding', fraction: 0 });
    try {
      const result = await analyzeFile(file, (stage, fraction) =>
        setState({ kind: 'working', stage, fraction }),
      );
      setState({ kind: 'done', analysis: result.analysis, seconds: result.seconds });
    } catch (error) {
      setState({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <main className="shell">
      <h1>soundscape</h1>
      <p>The music theory of your recording. The file is analysed on this device.</p>
      <label>
        Audio file{' '}
        <input
          type="file"
          accept="audio/*"
          onChange={(event) => void onFile(event.currentTarget.files?.[0])}
        />
      </label>
      {state.kind === 'working' && (
        <progress aria-label={`Analysing: ${state.stage}`} max={1} value={state.fraction} />
      )}
      {state.kind === 'done' && (
        <output aria-label="Analysis">
          Key {mainKey(state.analysis) ?? 'unknown'} · tempo{' '}
          {state.analysis.tempo === undefined
            ? 'unknown'
            : `${Math.round(state.analysis.tempo)} BPM`}{' '}
          · {state.analysis.chords?.length ?? 0} chords · {state.seconds.toFixed(1)} s
        </output>
      )}
      {state.kind === 'error' && <p role="alert">Could not analyse this file: {state.message}</p>}
    </main>
  );
}
