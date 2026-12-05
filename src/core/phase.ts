// Beat phase: choose between the tracked beats and the beats shifted half a period, by where the
// harmony changes (ADR 0027). The onset envelope cannot decide this: the tracker already follows
// it, and guitar styles that accent the "and" put the strongest onsets there. Kept apart from the
// chromagram and onset code, which a native port mirrors.
import type { Audio } from './analysis.ts';
import { downsample, Fft, hann } from './dsp.ts';
import { midiToFrequency } from './pitch.ts';

export interface PhaseOptions {
  /** How far the evidence must favour the half-beats (as a t-like statistic) before shifting. */
  readonly margin?: number;
  /** Weight of the bass-range chroma change beside the full-range one. */
  readonly bassWeight?: number;
}

export const PHASE_DEFAULTS = { margin: 1.5, bassWeight: 1 } as const;

/** Frame of the phase chroma, in samples at the analysis rate (~170 ms): short enough to tell half-beats apart. */
const FRAME = 2048;
const HOP = 256;
/** Chroma ranges: all notes (C2–B6) and the bass (C2–B3). */
const FULL: readonly [number, number] = [36, 95];
const BASS: readonly [number, number] = [36, 59];
/** Fewer beats than this leave too few half-beats to compare. */
const MIN_BEATS = 8;

export interface BeatPhase {
  /** The beats, shifted half a period when the evidence said so. */
  readonly beats: number[];
  readonly shifted: boolean;
  /** Positive when the harmony changes on the tracked beats, negative on the half-beats. */
  readonly evidence: number;
}

/**
 * Lay a half-beat grid over the beats (each beat, then the midpoint to the next) and measure the
 * chroma change at each grid point: 1 − cosine between the chroma of the half-beat before and the
 * half-beat after, once over all notes and once over the bass. Each series is z-scored and the
 * points on the beats compared with the midpoints (difference of means times
 * √(nOn·nOff / (nOn + nOff)), as `findDownbeats` scores a phase). When the weighted sum is below
 * −`margin`, the harmony moves between the beats and the beats are moved to the midpoints (plus
 * half a period before the first and after the last, inside the audio).
 */
export function correctBeatPhase(
  audio: Audio,
  beats: readonly number[],
  options: PhaseOptions = {},
): BeatPhase {
  const { margin, bassWeight } = { ...PHASE_DEFAULTS, ...options };
  if (beats.length < MIN_BEATS) return { beats: [...beats], shifted: false, evidence: 0 };
  const grid = halfBeatGrid(beats);
  const { full, bass, hop } = phaseChroma(audio);
  const evidence =
    onBeatLead(chromaChange(full, hop, grid)) +
    bassWeight * onBeatLead(chromaChange(bass, hop, grid));
  const duration = audio.samples.length / audio.sampleRate;
  return evidence < -margin
    ? { beats: shiftHalfBeat(beats, duration), shifted: true, evidence }
    : { beats: [...beats], shifted: false, evidence };
}

/** Each beat followed by the midpoint to the next: beats at even indices, midpoints at odd. */
export function halfBeatGrid(beats: readonly number[]): number[] {
  return beats.flatMap((b, i) => {
    const next = beats[i + 1];
    return next === undefined ? [b] : [b, (b + next) / 2];
  });
}

/**
 * The midpoints between beats, plus one half period before the first beat and one after the last
 * when they fall inside `duration` seconds.
 */
export function shiftHalfBeat(beats: readonly number[], duration: number): number[] {
  if (beats.length < 2) return [...beats];
  const first = beats[0] ?? 0;
  const last = beats.at(-1) ?? 0;
  const before = first - ((beats[1] ?? first) - first) / 2;
  const after = last + (last - (beats.at(-2) ?? last)) / 2;
  const middle = beats.slice(1).map((b, i) => ((beats[i] ?? b) + b) / 2);
  return [...(before >= 0 ? [before] : []), ...middle, ...(after <= duration ? [after] : [])];
}

/**
 * Z-score the series, then the mean at even indices minus the mean at odd ones, times
 * √(nEven·nOdd / (nEven + nOdd)). 0 for a constant series.
 */
export function onBeatLead(series: readonly number[]): number {
  return groupLead(series, (i) => i % 2 === 0);
}

/**
 * Z-score the series, then the mean of the points `inGroup` picks minus the mean of the rest,
 * times √(nIn·nOut / (nIn + nOut)): a t-like statistic. 0 for a constant series or an empty side.
 */
export function groupLead(series: readonly number[], inGroup: (index: number) => boolean): number {
  const n = series.length;
  if (n < 2) return 0;
  const mean = series.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(series.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  if (!(sd > 1e-12)) return 0;
  let sumIn = 0;
  let sumOut = 0;
  let nIn = 0;
  let nOut = 0;
  series.forEach((v, i) => {
    const z = (v - mean) / sd;
    if (inGroup(i)) {
      sumIn += z;
      nIn++;
    } else {
      sumOut += z;
      nOut++;
    }
  });
  if (nIn === 0 || nOut === 0) return 0;
  return (sumIn / nIn - sumOut / nOut) * Math.sqrt((nIn * nOut) / (nIn + nOut));
}

/** Short-frame chroma over all notes and over the bass, from one pass of FFTs. */
function phaseChroma(input: Audio) {
  const audio = downsample(input);
  const fft = new Fft(FRAME);
  const window = hann(FRAME);
  const spectrum = new Float64Array(FRAME / 2 + 1);
  const binHz = audio.sampleRate / FRAME;
  const notes = [];
  for (let midi = FULL[0]; midi <= FULL[1]; midi++) {
    const nearest = Math.round(midiToFrequency(midi) / binHz);
    notes.push({
      pc: midi % 12,
      bass: midi <= BASS[1],
      low: Math.min(Math.ceil(midiToFrequency(midi - 0.5) / binHz), nearest),
      high: Math.max(Math.floor(midiToFrequency(midi + 0.5) / binHz), nearest),
    });
  }
  const count = Math.max(1, Math.ceil(audio.samples.length / HOP));
  const full: Float64Array[] = [];
  const bass: Float64Array[] = [];
  for (let f = 0; f < count; f++) {
    fft.magnitudes(audio.samples, f * HOP - FRAME / 2, window, spectrum);
    const all = new Float64Array(12);
    const low = new Float64Array(12);
    for (const note of notes) {
      let energy = 0;
      for (let k = note.low; k <= note.high; k++) energy += (spectrum[k] ?? 0) ** 2;
      const amplitude = Math.sqrt(energy);
      all[note.pc] = (all[note.pc] ?? 0) + amplitude;
      if (note.bass) low[note.pc] = (low[note.pc] ?? 0) + amplitude;
    }
    full.push(all);
    bass.push(low);
  }
  return { full, bass, hop: HOP / audio.sampleRate };
}

/**
 * Per grid point, 1 − cosine between the unit chroma of the grid step before it and of the step
 * from it; 0 at the first point or where either side is silent. A step's chroma sums the frames
 * that start inside it (at least one).
 */
function chromaChange(
  frames: readonly Float64Array[],
  hop: number,
  grid: readonly number[],
): number[] {
  const step = (grid[1] ?? 0) - (grid[0] ?? 0);
  const units = grid.map((start, i) =>
    unit(sumFrames(frames, hop, start, grid[i + 1] ?? start + step)),
  );
  return units.map((after, i) => {
    const before = units[i - 1];
    return before === undefined ? 0 : 1 - cosine(before, after);
  });
}

function sumFrames(frames: readonly Float64Array[], hop: number, start: number, end: number) {
  const sum = new Float64Array(12);
  const from = Math.max(0, Math.ceil(start / hop));
  const to = Math.max(from + 1, Math.ceil(end / hop));
  for (let i = from; i < Math.min(to, frames.length); i++) {
    const frame = frames[i];
    if (frame) for (let k = 0; k < 12; k++) sum[k] = (sum[k] ?? 0) + (frame[k] ?? 0);
  }
  return sum;
}

function unit(v: Float64Array): Float64Array {
  const norm = Math.hypot(...v);
  return norm > 0 ? v.map((x) => x / norm) : v;
}

/** Cosine of two unit vectors; 1 when either is silent, so silence reads as no change. */
function cosine(a: Float64Array, b: Float64Array): number {
  if (!(Math.hypot(...a) > 0) || !(Math.hypot(...b) > 0)) return 1;
  let dot = 0;
  for (let k = 0; k < 12; k++) dot += (a[k] ?? 0) * (b[k] ?? 0);
  return dot;
}
