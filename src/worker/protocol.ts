import type { Analysis, AnalysisStage } from '@/core/analysis.ts';

/** Main thread → worker: decoded audio, one array per channel, transferred rather than copied. */
export interface AnalyzeRequest {
  readonly type: 'analyze';
  readonly channels: readonly Float32Array[];
  readonly sampleRate: number;
}

/** Worker → main thread. One `result` or `error` ends each request. */
export type WorkerMessage =
  | { readonly type: 'progress'; readonly stage: AnalysisStage | 'mono'; readonly fraction: number }
  | { readonly type: 'result'; readonly analysis: Analysis; readonly seconds: number }
  | { readonly type: 'error'; readonly message: string };
