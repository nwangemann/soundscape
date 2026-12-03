// Downbeats and meter from harmony: bars start where the chroma changes and chords start. Onset
// strength and bass energy were tried and pick the wrong beat (ADR 0024), so they are not used.
import type { ChordEstimate } from './analysis.ts';
import type { Chromagram } from './chroma.ts';
import { segmentChroma } from './chords.ts';

export interface DownbeatOptions {
  /**
   * How much the best 3/4 phase must outscore the best 4/4 phase before the meter reads 3. Most
   * music is in 4, and with few bars a 3 can win by chance.
   */
  readonly meterBias?: number;
  /** Beats on each side compared for the chroma change at a beat. */
  readonly changeSpan?: number;
}

export const DOWNBEAT_DEFAULTS = { meterBias: 4, changeSpan: 2 } as const;

/** Where the bars start, how many beats they hold, and how sure the placement is. */
export interface Bars {
  /** Bar starts in seconds: a subset of the beats. */
  readonly downbeats: number[];
  /** 3 or 4. */
  readonly beatsPerBar: number;
  /** How clearly the chosen bar phase beat the next best, 0–1. */
  readonly confidence: number;
}

/** Fewer beats than this give too few bars to choose a phase. */
const MIN_BEATS = 8;
const METERS = [3, 4] as const;

/**
 * Find the bars among the beats. Each beat gets an evidence value: how much the chroma changes
 * there (1 − cosine between the `changeSpan` beats before and after) plus whether a chord starts
 * on it, each as a z-score. For meter 3 and 4 and each phase, the evidence on the phase's beats
 * is compared with the rest as a mean difference scaled by √(nIn·nOut / (nIn + nOut)), so more
 * bars weigh more. The meter is 4 unless 3 wins by more than `meterBias`; the downbeats are the
 * best phase's beats; the confidence is that phase's lead over the meter's runner-up phase,
 * relative to its score. Returns `undefined` under 8 beats.
 */
export function findDownbeats(
  chroma: Chromagram,
  beats: readonly number[],
  chords: readonly ChordEstimate[],
  options: DownbeatOptions = {},
): Bars | undefined {
  const { meterBias, changeSpan } = { ...DOWNBEAT_DEFAULTS, ...options };
  const n = beats.length;
  if (n < MIN_BEATS) return undefined;

  const evidence = sumSeries(
    zScore(chromaChange(chroma, beats, changeSpan)),
    zScore(chordStarts(beats, chords)),
  );

  const best = METERS.map((meter) => {
    const scores = Array.from({ length: meter }, (_, phase) => phaseScore(evidence, meter, phase));
    const order = scores.map((_, p) => p).toSorted((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
    const top = order[0] ?? 0;
    return {
      meter,
      phase: top,
      score: scores[top] ?? 0,
      runnerUp: scores[order[1] ?? top] ?? 0,
    };
  });
  const [three, four] = best;
  if (!three || !four) return undefined;
  const chosen = three.score > four.score + meterBias ? three : four;
  const confidence =
    chosen.score > 0 ? clamp01((chosen.score - chosen.runnerUp) / chosen.score) : 0;
  return {
    downbeats: beats.filter((_, i) => i % chosen.meter === chosen.phase),
    beatsPerBar: chosen.meter,
    confidence,
  };
}

/**
 * Per beat, 1 − cosine similarity between the summed unit chroma of the `span` beats before it
 * and of the `span` beats from it (fewer at the edges); 0 on the first beat. Each beat's chroma
 * runs to the next beat, the last one for one median beat period.
 */
export function chromaChange(
  chroma: Chromagram,
  beats: readonly number[],
  span: number = DOWNBEAT_DEFAULTS.changeSpan,
): number[] {
  const period = medianGap(beats);
  const units = beats.map((start, i) =>
    unit(segmentChroma(chroma, start, beats[i + 1] ?? start + period)),
  );
  return units.map((_, i) => {
    if (i === 0) return 0;
    const before = sumVectors(units.slice(Math.max(0, i - span), i));
    const after = sumVectors(units.slice(i, i + span));
    return 1 - cosine(before, after);
  });
}

/** Per beat, 1 when a chord that is not "N" starts on it (within 1 µs), else 0. */
export function chordStarts(beats: readonly number[], chords: readonly ChordEstimate[]): number[] {
  const starts = chords.filter((c) => c.chord !== null).map((c) => c.start);
  return beats.map((b) => (starts.some((s) => Math.abs(s - b) < 1e-6) ? 1 : 0));
}

/**
 * The evidence on beats `i % meter === phase` against the rest: the difference of the means
 * times √(nIn·nOut / (nIn + nOut)).
 */
function phaseScore(evidence: readonly number[], meter: number, phase: number): number {
  let sumIn = 0;
  let sumOut = 0;
  let nIn = 0;
  let nOut = 0;
  evidence.forEach((v, i) => {
    if (i % meter === phase) {
      sumIn += v;
      nIn++;
    } else {
      sumOut += v;
      nOut++;
    }
  });
  if (nIn === 0 || nOut === 0) return 0;
  return (sumIn / nIn - sumOut / nOut) * Math.sqrt((nIn * nOut) / (nIn + nOut));
}

/** (x − mean) / standard deviation; all zeros for a constant series. */
function zScore(series: readonly number[]): number[] {
  const mean = series.reduce((a, b) => a + b, 0) / series.length;
  const sd = Math.sqrt(series.reduce((a, b) => a + (b - mean) ** 2, 0) / series.length);
  return series.map((v) => (sd > 1e-12 ? (v - mean) / sd : 0));
}

function sumSeries(a: readonly number[], b: readonly number[]): number[] {
  return a.map((v, i) => v + (b[i] ?? 0));
}

function medianGap(beats: readonly number[]): number {
  const gaps = beats
    .slice(1)
    .map((t, i) => t - (beats[i] ?? 0))
    .toSorted((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] ?? 0.5;
}

function unit(v: Float64Array): Float64Array {
  const norm = Math.hypot(...v);
  return norm > 0 ? v.map((x) => x / norm) : v;
}

function sumVectors(vectors: readonly Float64Array[]): Float64Array {
  const sum = new Float64Array(12);
  for (const v of vectors) for (let i = 0; i < 12; i++) sum[i] = (sum[i] ?? 0) + (v[i] ?? 0);
  return sum;
}

/** Cosine similarity; 1 when either vector is silent, so silence reads as no change. */
function cosine(a: Float64Array, b: Float64Array): number {
  const na = Math.hypot(...a);
  const nb = Math.hypot(...b);
  if (!(na > 0) || !(nb > 0)) return 1;
  let dot = 0;
  for (let i = 0; i < 12; i++) dot += (a[i] ?? 0) * (b[i] ?? 0);
  return dot / (na * nb);
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
