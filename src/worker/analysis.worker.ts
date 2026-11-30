// Runs the analysis off the main thread: mixes the decoded channels to mono, then calls
// `analyze()`, posting progress after each stage and the result at the end.
import { analyze } from '@/core/analysis.ts';
import { mixToMono } from '@/core/mono.ts';
import type { AnalyzeRequest, WorkerMessage } from './protocol.ts';

// The project compiles against the DOM lib, so give the worker scope just the two members used.
interface WorkerScope {
  postMessage(message: WorkerMessage): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<AnalyzeRequest>) => void): void;
}
const scope = self as unknown as WorkerScope;
// A worker's postMessage has no target origin; the rule is for window.postMessage.
// oxlint-disable-next-line unicorn/require-post-message-target-origin
const post = (message: WorkerMessage) => scope.postMessage(message);

scope.addEventListener('message', (event) => {
  const { channels, sampleRate } = event.data;
  try {
    const started = performance.now();
    const samples = mixToMono(channels);
    post({ type: 'progress', stage: 'mono', fraction: 0 });
    const analysis = analyze(
      { samples, sampleRate },
      { onProgress: ({ stage, fraction }) => post({ type: 'progress', stage, fraction }) },
    );
    post({ type: 'result', analysis, seconds: (performance.now() - started) / 1000 });
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
});
