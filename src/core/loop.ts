import type { Analysis, Audio, ChordEstimate } from './analysis.ts';
import { BEAT_DEFAULTS } from './beat.ts';
import { chromagram, type Chromagram } from './chroma.ts';
import { ANALYSIS_MAX_RATE, downsample } from './dsp.ts';
import { trackChords } from './chords.ts';
import { labelNumerals } from './harmony.ts';
import { refineKeysWithChords, trackKeys } from './key.ts';
import { onsetEnvelope, type OnsetEnvelope } from './onset.ts';

/** Tempi a loop's beat count may imply, in beats per minute. */
const MIN_BPM = 50;
const MAX_BPM = 220;
/** Bar counts and meters a recorded loop is assumed to hold: whole bars, a power of two of them, or three. */
const BAR_COUNTS = [1, 2, 3, 4, 8, 16] as const;
const METERS = [4, 3] as const;
/** Score multiplier for readings in 3: below 1, a loop is read in 4 unless 3 fits clearly better. */
const TRIPLE_WEIGHT = 0.7;
/** The loop is analysed as the middle of this many copies played end to end. */
export const LOOP_COPIES = 3;

/** One reading of a loop's length as a whole number of beats. */
export interface TempoCandidate {
  /** Beats in the loop. */
  readonly beats: number;
  readonly bars: number;
  readonly beatsPerBar: number;
  readonly bpm: number;
  /** How well the onsets repeat at this beat, times the tempo prior; candidates are sorted by it. */
  readonly score: number;
}

export interface LoopOptions {
  /**
   * Beats in the loop, when the player has said (or corrected) it. Without it the best-scoring
   * candidate is used.
   */
  readonly beats?: number;
  /** Beats in a bar, used with `beats`; 4 when absent. */
  readonly beatsPerBar?: number;
}

/** The analysis of a loop: no cadences or sections, and the tempo readings that were considered. */
export interface LoopAnalysis extends Analysis {
  /** Every plausible reading of the loop's length, best first. Empty when `beats` was given. */
  readonly tempoCandidates: readonly TempoCandidate[];
}

/**
 * Analyse a recorded loop: audio that starts on the first beat of a bar, holds whole bars and
 * repeats seamlessly. Its length fixes what a file leaves to be guessed:
 *
 * - the tempo is one of a few values, 60 × beats ÷ length for each whole-bar beat count (see
 *   `tempoCandidates`), so it is ranked, not searched for;
 * - the beats are an even grid from the start and the bars start at zero, so nothing is tracked;
 * - the music wraps, so chroma, onsets and the chord smoothing all read across the seam: the
 *   loop is analysed as the middle of three copies played end to end.
 *
 * One key covers the whole loop.
 */
export function analyzeLoop(audio: Audio, options: LoopOptions = {}): LoopAnalysis {
  const length = audio.samples.length / audio.sampleRate;
  if (!(length > 0)) return { tempoCandidates: [] };
  return analyzeLoopFeatures(loopFeatures(audio), options);
}

/**
 * What the loop analysis reads from the sound: the chromagram and the onset envelope of the loop
 * played `LOOP_COPIES` times end to end, and the loop's length in seconds. Nearly all of the
 * analysis time goes here, so a host with fast signal code of its own can compute these itself
 * (the same frames, hops and scaling as `chromagram` and `onsetEnvelope`) and call
 * `analyzeLoopFeatures`.
 */
export interface LoopFeatures {
  readonly length: number;
  readonly chroma: Chromagram;
  readonly onsets: OnsetEnvelope;
}

export function loopFeatures(audio: Audio): LoopFeatures {
  // Down to the analysis rate once, on one copy (the filter wraps across the seam, as it would
  // between copies); the feature functions then leave the tiled audio's rate alone.
  const tiled = tile(downsample(audio, ANALYSIS_MAX_RATE, true));
  return {
    length: audio.samples.length / audio.sampleRate,
    chroma: chromagram(tiled),
    onsets: onsetEnvelope(tiled),
  };
}

/** The loop analysis from its features (see `analyzeLoop` and `LoopFeatures`). */
export function analyzeLoopFeatures(
  features: LoopFeatures,
  options: LoopOptions = {},
): LoopAnalysis {
  const { length, chroma } = features;
  if (!(length > 0)) return { tempoCandidates: [] };
  const candidates = options.beats === undefined ? tempoCandidates(features.onsets, length) : [];
  const beatCount = options.beats ?? candidates[0]?.beats ?? fallbackBeats(length);
  const beatsPerBar = options.beatsPerBar ?? candidates[0]?.beatsPerBar ?? 4;
  const period = length / beatCount;

  const grid = Array.from({ length: LOOP_COPIES * beatCount + 1 }, (_, i) => i * period);
  const chords = middleCopy(trackChords(chroma, grid), length);
  const loopChroma = middleFrames(chroma, length);
  // A cost no fit can repay keeps the whole loop in one key.
  const keys = refineKeysWithChords(
    trackKeys(loopChroma, { switchCost: Number.MAX_SAFE_INTEGER }).map((key) => ({
      ...key,
      start: 0,
      end: length,
    })),
    loopChroma,
    chords,
    // A short loop may hold only a chord or two, so the profile alone often lands a third away:
    // weigh the chords' own keys too, and the profile more (ADR 0026, amendment of 2026-12-06).
    { chordKeys: true, profileWeight: 1 },
  );
  const beats = Array.from({ length: beatCount }, (_, i) => i * period);
  return {
    keys,
    chords,
    numerals: labelNumerals(chords, keys),
    tempo: 60 / period,
    beats,
    downbeats: beats.filter((_, i) => i % beatsPerBar === 0),
    beatsPerBar,
    barConfidence: 1,
    tempoCandidates: candidates,
  };
}

/**
 * Rank the readings of a loop's length as whole bars of 4 or 3 beats. `onsets` is the envelope of
 * the loop played `LOOP_COPIES` times; each candidate is scored as `estimateTempo` scores a lag (the
 * onsets' autocorrelation at the beat, at half of it and at twice it, times the same tempo
 * prior), measured over the middle copy so every lag reads across the seam.
 */
export function tempoCandidates(
  onsets: OnsetEnvelope,
  length: number,
  tripleWeight = TRIPLE_WEIGHT,
): TempoCandidate[] {
  const { preferredBpm, priorWidth, halfWeight, doubleWeight } = BEAT_DEFAULTS;
  const { values, hop } = onsets;
  const first = Math.round(length / hop);
  const count = Math.round(length / hop);
  const positive = (i: number) => Math.max(0, values[i] ?? 0);
  /** Mean product of the middle copy with itself `lag` frames later (linear between frames). */
  const autocorrelation = (lag: number) => {
    const whole = Math.floor(lag);
    const part = lag - whole;
    let sum = 0;
    for (let i = first; i < first + count; i++)
      sum += positive(i) * (positive(i + whole) * (1 - part) + positive(i + whole + 1) * part);
    return count === 0 ? 0 : sum / count;
  };

  const out: TempoCandidate[] = [];
  for (const beatsPerBar of METERS) {
    for (const bars of BAR_COUNTS) {
      const beats = bars * beatsPerBar;
      const bpm = (60 * beats) / length;
      if (bpm < MIN_BPM || bpm > MAX_BPM) continue;
      const lag = length / beats / hop;
      const metrical =
        autocorrelation(lag) +
        halfWeight * autocorrelation(lag / 2) +
        doubleWeight * autocorrelation(2 * lag);
      const prior = Math.exp(-0.5 * (Math.log2(bpm / preferredBpm) / priorWidth) ** 2);
      const meter = beatsPerBar === 3 ? tripleWeight : 1;
      out.push({ beats, bars, beatsPerBar, bpm, score: metrical * prior * meter });
    }
  }
  return out.toSorted((a, b) => b.score - a.score);
}

/** For a loop too short or long for any candidate: whole bars of 4 nearest the preferred tempo. */
function fallbackBeats(length: number): number {
  const ideal = (length * BEAT_DEFAULTS.preferredBpm) / 60;
  return 4 * Math.max(1, 2 ** Math.round(Math.log2(Math.max(ideal, 1) / 4)));
}

/** The audio repeated `LOOP_COPIES` times. */
function tile(audio: Audio): Audio {
  const samples = new Float32Array(LOOP_COPIES * audio.samples.length);
  for (let c = 0; c < LOOP_COPIES; c++) samples.set(audio.samples, c * audio.samples.length);
  return { samples, sampleRate: audio.sampleRate };
}

/** The chords of the middle copy, cut at its ends and timed from its start. */
function middleCopy(chords: readonly ChordEstimate[], length: number): ChordEstimate[] {
  return chords
    .filter((c) => c.end > length && c.start < 2 * length)
    .map((c) => ({
      ...c,
      start: Math.max(c.start, length) - length,
      end: Math.min(c.end, 2 * length) - length,
    }))
    .filter((c) => c.end - c.start > 1e-9);
}

/** The frames of the middle copy as a chromagram of their own. */
function middleFrames(chroma: Chromagram, length: number): Chromagram {
  const first = Math.round(length / chroma.hop);
  const last = Math.round((2 * length) / chroma.hop);
  return {
    frames: chroma.frames.slice(first, Math.max(last, first + 1)),
    hop: chroma.hop,
    offset: 0,
  };
}
