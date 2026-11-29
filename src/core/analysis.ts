import type { Chord } from './chord.ts';
import { chromagram } from './chroma.ts';
import { trackKeys } from './key.ts';
import type { Mode } from './mode.ts';

/** A stretch of audio in one key. A single global key is one segment covering the whole file. */
export interface KeyEstimate {
  readonly start: number;
  readonly end: number;
  readonly tonic: number;
  readonly mode: Mode;
}

/** A stretch of audio holding one chord; `chord: null` means no chord ("N"). */
export interface ChordEstimate {
  readonly start: number;
  readonly end: number;
  readonly chord: Chord | null;
}

/**
 * What the analysis reports for one recording. Each part is optional, so a detector can be built
 * and measured on its own; the evaluation shows a missing part as not measured.
 */
export interface Analysis {
  readonly keys?: readonly KeyEstimate[];
  readonly chords?: readonly ChordEstimate[];
  /** Beats per minute. */
  readonly tempo?: number;
}

/** Mono audio at its sample rate. */
export interface Audio {
  readonly samples: Float32Array;
  readonly sampleRate: number;
}

/** Analyse a recording. Detectors are added here one by one: so far, the key. */
export function analyze(audio: Audio): Analysis {
  const chroma = chromagram(audio);
  return { keys: trackKeys(chroma) };
}
