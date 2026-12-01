import type { ChordEstimate } from './analysis.ts';
import type { Chord } from './chord.ts';
import type { Chromagram } from './chroma.ts';

/** Segment length when no beats were found. */
const FALLBACK_SEGMENT = 0.5;

export interface ChordOptions {
  /**
   * Cost of changing chord, in units of template similarity. Higher holds a chord through passing
   * notes; lower follows quick changes.
   */
  readonly switchCost?: number;
  /** A segment quieter than this share of the loud segments' energy is "N" (no chord). */
  readonly silence?: number;
  /** Exponent applied to each chroma value before matching; below 1 evens out loud notes. */
  readonly compression?: number;
  /**
   * Weight of the seventh in the seventh-chord variants of each triad: the major seventh over a
   * major triad, the minor seventh over a minor one. 0 matches plain triads only.
   */
  readonly seventhWeight?: number;
  /** Weight of the minor seventh over a major triad (the dominant seventh variant). */
  readonly dominantWeight?: number;
  /**
   * Template-score margin over the next-best label that counts as full confidence. It scales the
   * reported confidence only; it does not change which chords are chosen.
   */
  readonly confidenceMargin?: number;
}

export const CHORD_DEFAULTS = {
  switchCost: 0.15,
  silence: 0.05,
  compression: 1,
  seventhWeight: 0.5,
  dominantWeight: 0.75,
  confidenceMargin: 0.12,
} as const satisfies Required<ChordOptions>;

/** Candidate labels: 0–11 are C…B major, 12–23 are C…B minor, 24 is "N". */
const LABELS = 25;
const NO_CHORD = 24;

function chordOfIndex(index: number): Chord | null {
  if (index === NO_CHORD) return null;
  return { root: index % 12, quality: index < 12 ? 'maj' : 'min' };
}

/** A unit-length template with the given weight on each interval above the root. */
function template(root: number, weights: readonly (readonly [number, number])[]): Float64Array {
  const out = new Float64Array(12);
  for (const [interval, weight] of weights) out[(root + interval) % 12] = weight;
  const norm = Math.hypot(...out);
  return out.map((v) => v / norm);
}

/**
 * Templates for each of the 24 major and minor labels: the triad, and the triad with a seventh at
 * reduced weight (major: major and dominant seventh; minor: minor seventh). A label scores its
 * best-matching variant, so a played G7 or Cmaj7 still reads as G or C.
 */
export function chordTemplates(seventhWeight: number, dominantWeight: number): Float64Array[][] {
  return Array.from({ length: 24 }, (_, index) => {
    const root = index % 12;
    const minor = index >= 12;
    const triad: [number, number][] = [
      [0, 1],
      [minor ? 3 : 4, 1],
      [7, 1],
    ];
    const sevenths: [number, number][] = minor
      ? [[10, seventhWeight]]
      : [
          [11, seventhWeight],
          [10, dominantWeight],
        ];
    return [
      template(root, triad),
      ...sevenths.filter(([, w]) => w > 0).map((seventh) => template(root, [...triad, seventh])),
    ];
  });
}

/**
 * Segment boundaries: the beats, extended to the start and end of the audio with steps of the
 * median beat period so the lead-in and tail are covered too. With fewer than two beats, fixed
 * half-second steps.
 */
export function segmentBoundaries(beats: readonly number[], duration: number): number[] {
  const inside = beats.filter((t) => t > 0 && t < duration);
  if (inside.length < 2) {
    const steps = Math.max(1, Math.round(duration / FALLBACK_SEGMENT));
    return Array.from({ length: steps + 1 }, (_, i) => (i * duration) / steps);
  }
  const gaps = inside.slice(1).map((t, i) => t - (inside[i] ?? 0));
  const period = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? FALLBACK_SEGMENT;

  const before: number[] = [];
  for (let t = (inside[0] ?? 0) - period; t > period / 2; t -= period) before.unshift(t);
  const after: number[] = [];
  for (let t = (inside.at(-1) ?? 0) + period; t < duration - period / 2; t += period) after.push(t);
  return [0, ...before, ...inside, ...after, duration];
}

/** Mean chroma of the frames whose centres fall in [start, end); the nearest frame if none do. */
export function segmentChroma(chromagram: Chromagram, start: number, end: number): Float64Array {
  const { frames, hop, offset } = chromagram;
  const first = Math.max(0, Math.ceil((start - offset) / hop));
  const last = Math.min(frames.length, Math.ceil((end - offset) / hop));
  const sum = new Float64Array(12);
  if (last <= first) {
    const nearest = Math.min(frames.length - 1, Math.max(0, Math.round((start - offset) / hop)));
    return Float64Array.from(frames[nearest] ?? sum);
  }
  for (let f = first; f < last; f++) {
    const frame = frames[f];
    if (frame) for (let i = 0; i < 12; i++) sum[i] = (sum[i] ?? 0) + (frame[i] ?? 0);
  }
  return sum.map((v) => v / (last - first));
}

/**
 * Chord timeline from beat-synchronous chroma. Chroma is averaged between consecutive beats (see
 * `segmentBoundaries`), each segment is scored by cosine similarity against the 24 major and minor
 * triads (each label taking its best triad or seventh-chord variant), quiet segments are scored as "N", and a Viterbi pass picks the label sequence with the
 * best total score minus `switchCost` per change. Adjacent equal labels are merged.
 *
 * Each chord also gets a `confidence`, 0–1: in each of its beats, the chosen label's template
 * score minus the best other label's, divided by `confidenceMargin`, then averaged over the beats
 * by length and clamped. A low value means another chord (often one sharing two notes) matched
 * about as well, or smoothing held the chord through beats that fit another one better. "N" on
 * quiet beats scores how far below the silence threshold they are, so a fading tail is unsure.
 */
export function trackChords(
  chromagram: Chromagram,
  beats: readonly number[],
  options: ChordOptions = {},
): ChordEstimate[] {
  const { switchCost, silence, compression, seventhWeight, dominantWeight, confidenceMargin } = {
    ...CHORD_DEFAULTS,
    ...options,
  };
  const templates = chordTemplates(seventhWeight, dominantWeight);
  const { frames, hop, offset } = chromagram;
  const duration = offset + frames.length * hop;
  if (frames.length === 0 || duration <= 0) return [];

  const bounds = segmentBoundaries(beats, duration);
  const chromas = bounds
    .slice(1)
    .map((end, i) =>
      segmentChroma(chromagram, bounds[i] ?? 0, end).map((v) => Math.max(0, v) ** compression),
    );
  const energies = chromas.map((c) => c.reduce((a, b) => a + b, 0));
  // Loud reference: the 90th percentile, so a single spike does not set the scale.
  const loud = energies.toSorted((a, b) => a - b)[Math.floor(0.9 * (energies.length - 1))] ?? 0;

  const emissions = chromas.map((chroma, s) => {
    const out = new Float64Array(LABELS);
    if (!((energies[s] ?? 0) > silence * loud)) {
      out[NO_CHORD] = 1;
      return out;
    }
    const norm = Math.hypot(...chroma);
    templates.forEach((variants, k) => {
      let best = -Infinity;
      for (const variant of variants) {
        let dot = 0;
        for (let i = 0; i < 12; i++) dot += (chroma[i] ?? 0) * (variant[i] ?? 0);
        best = Math.max(best, dot / norm);
      }
      out[k] = best;
    });
    return out;
  });

  // Viterbi: staying is free, changing costs `switchCost`.
  let score = Float64Array.from(emissions[0] ?? new Float64Array(LABELS));
  const back: Uint8Array[] = [];
  for (let s = 1; s < emissions.length; s++) {
    let best = 0;
    for (let k = 1; k < LABELS; k++) if ((score[k] ?? 0) > (score[best] ?? 0)) best = k;
    const from = new Uint8Array(LABELS);
    const next = new Float64Array(LABELS);
    for (let k = 0; k < LABELS; k++) {
      const stay = score[k] ?? 0;
      const move = (score[best] ?? 0) - switchCost;
      from[k] = stay >= move ? k : best;
      next[k] = Math.max(stay, move) + (emissions[s]?.[k] ?? 0);
    }
    back.push(from);
    score = next;
  }
  let label = 0;
  for (let k = 1; k < LABELS; k++) if ((score[k] ?? 0) > (score[label] ?? 0)) label = k;
  const path = [label];
  for (let s = back.length - 1; s >= 0; s--) {
    label = back[s]?.[label] ?? label;
    path.push(label);
  }
  path.reverse();

  // Confidence, beat by beat: for a chord, how far its template score is above the best other
  // label's, in units of `confidenceMargin` (negative where smoothing held the chord through a
  // beat another label fits better); for "N" on a quiet beat, how far below the silence threshold
  // the beat is, from 0 at the threshold to 1 for silence. A chord's confidence is the mean over its
  // beats by length, clamped to 0–1.
  const threshold = silence * loud;
  const beatConfidence = (s: number, k: number) => {
    const energy = energies[s] ?? 0;
    if (k === NO_CHORD && !(energy > threshold)) return threshold > 0 ? 1 - energy / threshold : 1;
    return labelMargin(emissions[s] ?? new Float64Array(LABELS), k) / confidenceMargin;
  };
  const out: { start: number; end: number; label: number; margin: number }[] = [];
  path.forEach((k, s) => {
    const start = bounds[s] ?? 0;
    const end = bounds[s + 1] ?? duration;
    const margin = (end - start) * beatConfidence(s, k);
    const last = out.at(-1);
    if (last && last.label === k) {
      last.end = end;
      last.margin += margin;
    } else out.push({ start, end, label: k, margin });
  });
  return out.map(({ start, end, label: k, margin }) => ({
    start,
    end,
    chord: chordOfIndex(k),
    confidence: clamp01(margin / (end - start)),
  }));
}

/** How far `label`'s score is above the best other label's; negative when another scores higher. */
function labelMargin(scores: Float64Array, label: number): number {
  let rival = -Infinity;
  for (let k = 0; k < scores.length; k++) if (k !== label) rival = Math.max(rival, scores[k] ?? 0);
  return (scores[label] ?? 0) - rival;
}

function clamp01(x: number): number {
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
}
