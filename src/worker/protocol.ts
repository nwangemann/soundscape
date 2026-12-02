import type { Analysis, AnalysisStage } from '@/core/analysis.ts';

/** Main thread → worker: decoded audio, one array per channel, transferred rather than copied. */
export interface AnalyzeRequest {
  readonly type: 'analyze';
  readonly channels: readonly Float32Array[];
  readonly sampleRate: number;
}

/** Main thread → worker: the bytes of a MIDI file, transferred. */
export interface AnalyzeMidiRequest {
  readonly type: 'analyze-midi';
  readonly bytes: ArrayBuffer;
}

export type WorkerRequest = AnalyzeRequest | AnalyzeMidiRequest;

/**
 * Progress steps of the worker: `mono` (mixing audio channels), `reading` (parsing a MIDI file)
 * and `rendering` (synthesising a MIDI file's notes for playback), around the analysis stages.
 */
export type WorkerStage = AnalysisStage | 'mono' | 'reading' | 'rendering';

/**
 * Worker → main thread. One `result` or `error` ends each request. A MIDI result carries a WAV
 * of its notes for playback. An `input` error means the file itself could not be read.
 */
export type WorkerMessage =
  | { readonly type: 'progress'; readonly stage: WorkerStage; readonly fraction: number }
  | {
      readonly type: 'result';
      readonly analysis: Analysis;
      readonly seconds: number;
      readonly audio?: ArrayBuffer;
    }
  | { readonly type: 'error'; readonly message: string; readonly input?: true };
