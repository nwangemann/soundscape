import { useState } from 'react';
import type { Analysis } from '@/core/analysis.ts';
import { describeError, rejectFile, stageLabel } from '@/ui/files.ts';
import { ResultsHeader } from '@/ui/ResultsHeader.tsx';
import { Upload } from '@/ui/Upload.tsx';
import { analyzeFile, type ProgressStage } from '@/worker/client.ts';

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
      readonly analysis: Analysis;
      readonly seconds: number;
    }
  | { readonly kind: 'error'; readonly message: string };

export function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function onFile(file: File) {
    const rejection = rejectFile(file);
    if (rejection) {
      setState({ kind: 'error', message: rejection });
      return;
    }
    let stage: ProgressStage = 'decoding';
    setState({ kind: 'working', name: file.name, stage, fraction: 0 });
    try {
      const result = await analyzeFile(file, (next, fraction) => {
        stage = next;
        setState({ kind: 'working', name: file.name, stage: next, fraction });
      });
      setState({
        kind: 'done',
        name: file.name,
        analysis: result.analysis,
        seconds: result.seconds,
      });
    } catch (error) {
      setState({ kind: 'error', message: describeError(error, file, stage) });
    }
  }

  return (
    <Upload onFile={(file) => void onFile(file)} busy={state.kind === 'working'}>
      {state.kind === 'working' && (
        <div className="progress">
          <progress aria-label="Progress" max={1} value={state.fraction} />
          <p>
            {state.name}: {stageLabel(state.stage)}… {Math.round(state.fraction * 100)}%
          </p>
        </div>
      )}
      {state.kind === 'done' && (
        <ResultsHeader fileName={state.name} analysis={state.analysis} seconds={state.seconds} />
      )}
      {state.kind === 'error' && <p role="alert">{state.message}</p>}
    </Upload>
  );
}
