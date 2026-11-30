import type { Chord } from './chord.ts';
import { chromagram } from './chroma.ts';
import { trackChords } from './chords.ts';
import {
  findCadences,
  labelNumerals,
  type CadenceEstimate,
  type NumeralEstimate,
} from './harmony.ts';
import { estimateTempo, tempoFromBeats, trackBeats } from './beat.ts';
import { refineKeysWithChords, trackKeys } from './key.ts';
import { onsetEnvelope } from './onset.ts';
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
  /** Each chord as a Roman numeral in its key, with its harmonic function. */
  readonly numerals?: readonly NumeralEstimate[];
  readonly cadences?: readonly CadenceEstimate[];
  /** Beats per minute. */
  readonly tempo?: number;
  /** Beat times in seconds. */
  readonly beats?: readonly number[];
}

/** Mono audio at its sample rate. */
export interface Audio {
  readonly samples: Float32Array;
  readonly sampleRate: number;
}

/** Analyse a recording. Detectors are added here one by one: so far key, chords with Roman numerals and cadences, tempo and beats. */
export function analyze(audio: Audio): Analysis {
  const chroma = chromagram(audio);
  const onsets = onsetEnvelope(audio);
  const rough = estimateTempo(onsets);
  const beats = rough === undefined ? [] : trackBeats(onsets, rough);
  const tempo = tempoFromBeats(beats) ?? rough;
  const chords = trackChords(chroma, beats);
  const keys = refineKeysWithChords(trackKeys(chroma), chroma, chords);
  const numerals = labelNumerals(chords, keys);
  return {
    keys,
    chords,
    numerals,
    cadences: findCadences(numerals),
    ...(tempo !== undefined && { tempo, beats }),
  };
}
