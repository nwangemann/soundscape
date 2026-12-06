import type { Analysis, AnalysisStage } from '@/core/analysis.ts';
import type { NoteEvent } from '@/core/notes.ts';

/** Main thread → worker: decoded audio, one array per channel, transferred rather than copied. */
export interface AnalyzeRequest {
  readonly type: 'analyze';
  readonly channels: readonly Float32Array[];
  readonly sampleRate: number;
}

/** The score formats read from their notes rather than decoded as audio. */
export type ScoreFormat = 'midi' | 'musicxml';

/** Main thread → worker: the bytes of a MIDI or uncompressed MusicXML file, transferred. */
export interface AnalyzeScoreRequest {
  readonly type: 'analyze-score';
  readonly format: ScoreFormat;
  readonly bytes: ArrayBuffer;
}

export type WorkerRequest = AnalyzeRequest | AnalyzeScoreRequest;

/**
 * Progress steps of the worker: `mono` (mixing audio channels), `reading` (parsing a score file)
 * and `rendering` (synthesising its notes for playback), around the analysis stages.
 */
export type WorkerStage = AnalysisStage | 'mono' | 'reading' | 'rendering';

/**
 * Worker → main thread. One `result` or `error` ends each request. A score file's result carries a
 * WAV of its notes for playback. `envelope` is the loudness outline of the audio (the file's own,
 * or the rendered notes'), for the page background. An `input` error means the file itself could
 * not be read.
 */
export type WorkerMessage =
  | { readonly type: 'progress'; readonly stage: WorkerStage; readonly fraction: number }
  | {
      readonly type: 'result';
      readonly analysis: Analysis;
      readonly seconds: number;
      readonly envelope: Float32Array;
      readonly audio?: ArrayBuffer;
    }
  | { readonly type: 'error'; readonly message: string; readonly input?: true };

/** Sample rate the melody model takes: mono audio is resampled to it on the main thread. */
export const MELODY_SAMPLE_RATE = 22050;

/** Main thread → melody worker: mono audio at `MELODY_SAMPLE_RATE`, transferred. */
export interface MelodyRequest {
  readonly type: 'melody';
  readonly id: number;
  readonly samples: Float32Array;
}

/**
 * Melody worker → main thread. One `notes`, `unavailable` or `error` ends each request.
 * `unavailable` means there is no hardware-accelerated WebGL, so no notes are detected.
 * `tensorBytes` is what TF.js holds after the run, which returns to its level after the model
 * loaded when the run cleaned up after itself.
 */
export type MelodyMessage =
  | { readonly type: 'progress'; readonly id: number; readonly fraction: number }
  | {
      readonly type: 'notes';
      readonly id: number;
      readonly notes: readonly NoteEvent[];
      readonly seconds: number;
      readonly tensorBytes: number;
    }
  | { readonly type: 'unavailable'; readonly id: number; readonly message: string }
  | { readonly type: 'error'; readonly id: number; readonly message: string };
