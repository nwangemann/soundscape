import type { SectionEstimate } from './analysis.ts';
import type { Chromagram } from './chroma.ts';
import { segmentBoundaries, segmentChroma } from './chords.ts';

export interface SectionOptions {
  /**
   * Beats compared at a time: two beats are as similar as the runs of this many beats centred on
   * them. Longer runs make repeated passages stand out from single chords that happen to match.
   */
  readonly run?: number;
  /** Share of all beats each beat keeps as its nearest neighbours when finding recurrences. */
  readonly neighbours?: number;
  /** Blur of the structure features over time and lag, in beats. */
  readonly blur?: number;
  /** Half-width of the checkerboard kernel, in beats: how much music each side of a boundary sees. */
  readonly kernel?: number;
  /** Novelty a boundary needs, 0–1 (the difference in similarity within and across the boundary). */
  readonly threshold?: number;
  /** Shortest section, in beats. Boundaries closer than this to each other or to the ends are dropped. */
  readonly minLength?: number;
  /** How far, in beats, a boundary may move to the strongest nearby chord change. */
  readonly refine?: number;
  /** Share of recurring beats, 0–1, at which a section repeats an earlier one and takes its label. */
  readonly repeat?: number;
}

export const SECTION_DEFAULTS = {
  run: 8,
  neighbours: 0.03,
  blur: 2,
  kernel: 16,
  threshold: 0.1,
  minLength: 16,
  refine: 2,
  repeat: 0.45,
} as const satisfies Required<SectionOptions>;

/** Half-width, in beats, of the checkerboard that finds chord changes for refining boundaries. */
const CHANGE_KERNEL = 2;

/** The boundary within `radius` beats of `at` where `change` is greatest; `at` itself on ties. */
function snap(change: Float64Array, at: number, radius: number): number {
  let best = at;
  for (let i = at - radius; i <= at + radius; i++) {
    if (i <= 0 || i >= change.length - 1) continue;
    if ((change[i] ?? 0) > (change[best] ?? 0)) best = i;
  }
  return best;
}

/** Unit-length beat-synchronous chroma (zero for silent beats) with the beat boundaries. */
function beatFeatures(chromagram: Chromagram, beats: readonly number[]) {
  const { frames, hop, offset } = chromagram;
  const duration = offset + frames.length * hop;
  const bounds = segmentBoundaries(beats, duration);
  const features = bounds.slice(1).map((end, i) => {
    const chroma = segmentChroma(chromagram, bounds[i] ?? 0, end).map((v) => Math.max(0, v));
    const norm = Math.hypot(...chroma);
    return norm > 0 ? chroma.map((v) => v / norm) : chroma;
  });
  return { bounds, features };
}

/** Cosine similarity of every pair of beats, as rows of a symmetric matrix. */
export function selfSimilarity(features: readonly Float64Array[]): Float64Array[] {
  const n = features.length;
  const out = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    const a = features[i] ?? new Float64Array(12);
    for (let j = i; j < n; j++) {
      const b = features[j] ?? new Float64Array(12);
      let dot = 0;
      for (let k = 0; k < 12; k++) dot += (a[k] ?? 0) * (b[k] ?? 0);
      (out[i] as Float64Array)[j] = dot;
      (out[j] as Float64Array)[i] = dot;
    }
  }
  return out;
}

/**
 * Average each entry with its neighbours along its diagonal over `run` beats centred on it, so
 * beat i and beat j are as similar as the runs around them. Repeated passages become bright
 * diagonal stripes and chords that match by chance fade.
 */
export function smoothDiagonals(matrix: readonly Float64Array[], run: number): Float64Array[] {
  const n = matrix.length;
  const length = Math.max(1, Math.round(run));
  const from = -Math.floor(length / 2);
  return Array.from({ length: n }, (_, i) => {
    const row = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      let sum = 0;
      let count = 0;
      for (let k = from; k < from + length; k++) {
        const value = matrix[i + k]?.[j + k];
        if (value === undefined) continue;
        sum += value;
        count++;
      }
      row[j] = count > 0 ? sum / count : 0;
    }
    return row;
  });
}

/**
 * Checkerboard novelty at each beat boundary 0…n (boundary i lies before beat i): the
 * Gaussian-weighted mean similarity within the `kernel` beats on each side, minus that across the
 * boundary, halved so it runs from -1 to 1 for similarities in 0–1. Beats outside 0…n-1 are left
 * out. `similarity(i, j)` is only asked for beats less than two kernels apart.
 */
export function checkerboardNovelty(
  n: number,
  similarity: (i: number, j: number) => number,
  kernel: number,
): Float64Array {
  const width = Math.max(1, Math.round(kernel));
  const taper = Array.from({ length: 2 * width }, (_, k) => {
    const x = (k - width + 0.5) / (width / 2);
    return Math.exp(-0.5 * x * x);
  });
  const out = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    let within = 0;
    let withinWeight = 0;
    let across = 0;
    let acrossWeight = 0;
    for (let a = -width; a < width; a++) {
      const r = i + a;
      if (r < 0 || r >= n) continue;
      for (let b = -width; b < width; b++) {
        const c = i + b;
        if (c < 0 || c >= n) continue;
        const w = (taper[a + width] ?? 0) * (taper[b + width] ?? 0);
        const value = similarity(r, c);
        if (a < 0 === b < 0) {
          within += w * value;
          withinWeight += w;
        } else {
          across += w * value;
          acrossWeight += w;
        }
      }
    }
    out[i] =
      withinWeight > 0 && acrossWeight > 0
        ? (within / withinWeight - across / acrossWeight) / 2
        : 0;
  }
  return out;
}

/**
 * Recurrence: beats i and j recur when each is among the other's `neighbours` most similar beats
 * (mutual nearest neighbours, a beat never its own).
 */
export function recurrence(matrix: readonly Float64Array[], neighbours: number): Uint8Array[] {
  const n = matrix.length;
  const k = Math.max(1, Math.round(neighbours));
  // Each row's k-th largest value among the other beats is its cut-off.
  const cutoff = matrix.map(
    (row, i) => [...row].filter((_, j) => j !== i).toSorted((a, b) => b - a)[k - 1] ?? Infinity,
  );
  return matrix.map((row, i) => {
    const out = new Uint8Array(n);
    for (let j = 0; j < n; j++) {
      const value = row[j] ?? 0;
      if (j !== i && value >= (cutoff[i] ?? 0) && value >= (cutoff[j] ?? 0)) out[j] = 1;
    }
    return out;
  });
}

/**
 * Structure features: for each beat, where its music recurs, as a row over lags -(n-1)…n-1 (index
 * n - 1 + l marks a recurrence with beat i + l), blurred over `blur` beats of time and lag, then
 * scaled to unit length. A beat's row changes at the edges of a section, because the places its
 * music comes back change.
 */
export function structureFeatures(rec: readonly Uint8Array[], blur: number): Float64Array[] {
  const n = rec.length;
  const width = Math.max(0, 2 * n - 1);
  const radius = Math.max(0, Math.round(blur));
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, k) => {
    const x = radius === 0 ? 0 : (k - radius) / (radius / 2);
    return Math.exp(-0.5 * x * x);
  });
  // Lag rows, blurred along lag.
  const lag = rec.map((row, i) => {
    const out = new Float64Array(width);
    for (let j = 0; j < n; j++) {
      if (!row[j]) continue;
      const l = n - 1 + j - i;
      for (let d = -radius; d <= radius; d++) {
        const m = l + d;
        if (m >= 0 && m < width) out[m] = (out[m] ?? 0) + (kernel[d + radius] ?? 0);
      }
    }
    return out;
  });
  // Then along time.
  return lag.map((_, i) => {
    const out = new Float64Array(width);
    for (let d = -radius; d <= radius; d++) {
      const row = lag[i + d];
      if (!row) continue;
      const w = kernel[d + radius] ?? 0;
      for (let l = 0; l < width; l++) out[l] = (out[l] ?? 0) + w * (row[l] ?? 0);
    }
    const norm = Math.hypot(...out);
    return norm > 0 ? out.map((v) => v / norm) : out;
  });
}

/**
 * Cosine similarity of unit vectors, for beats less than `band` apart only (the checkerboard never
 * looks further), computed once per pair.
 */
function bandedCosine(vectors: readonly Float64Array[], band: number) {
  const n = vectors.length;
  const cache = Array.from({ length: n }, () => new Float64Array(band).fill(NaN));
  return (i: number, j: number) => {
    const [lo, hi] = i <= j ? [i, j] : [j, i];
    const row = cache[lo] as Float64Array;
    const d = hi - lo;
    if (d >= band) return 0;
    let value = row[d] ?? NaN;
    if (Number.isNaN(value)) {
      const a = vectors[lo] as Float64Array;
      const b = vectors[hi] as Float64Array;
      value = 0;
      for (let k = 0; k < a.length; k++) value += (a[k] ?? 0) * (b[k] ?? 0);
      row[d] = value;
    }
    return value;
  };
}

/**
 * Boundaries from novelty, strongest first: each must reach `threshold` and lie at least
 * `minLength` beats from the ends and from every boundary already kept. Returned in time order.
 */
export function pickBoundaries(
  novelty: Float64Array,
  threshold: number,
  minLength: number,
): number[] {
  const n = novelty.length - 1;
  const order = [...novelty.keys()].toSorted((a, b) => (novelty[b] ?? 0) - (novelty[a] ?? 0));
  const kept: number[] = [];
  for (const i of order) {
    if ((novelty[i] ?? 0) < threshold) break;
    if (i < minLength || n - i < minLength) continue;
    if (kept.some((k) => Math.abs(k - i) < minLength)) continue;
    kept.push(i);
  }
  return kept.toSorted((a, b) => a - b);
}

/**
 * How alike two sections are, 0–1: the share of the shorter section's beats that recur in the
 * other one side by side, at the best alignment. The shorter section may slide anywhere along the
 * longer one and hang over its ends by up to half its length, so a repeat still matches when a
 * boundary is a bar out.
 */
function sectionSimilarity(
  matrix: readonly ArrayLike<number>[],
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const [[shortStart, shortEnd], [longStart, longEnd]] =
    a[1] - a[0] <= b[1] - b[0] ? [a, b] : [b, a];
  const length = shortEnd - shortStart;
  if (length <= 0) return 0;
  const slack = Math.floor(length / 2);
  let best = 0;
  for (let offset = longStart - slack; offset <= longEnd - length + slack; offset++) {
    let sum = 0;
    for (let t = 0; t < length; t++) {
      const j = offset + t;
      if (j >= longStart && j < longEnd) sum += matrix[shortStart + t]?.[j] ?? 0;
    }
    best = Math.max(best, sum / length);
  }
  return best;
}

/** "A"…"Z", then "AA", "AB"… */
function labelOf(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : labelOf(Math.floor(index / 26) - 1) + letter;
}

/**
 * The form of a recording from its beat-synchronous chroma (the same per-beat chroma as
 * `trackChords`), after Serrà et al.'s structure features:
 *
 * 1. Self-similarity of the beats' unit chroma, averaged along its diagonals over `run` beats so
 *    repeated passages stand out as stripes.
 * 2. Recurrence: pairs of beats that are each other's nearest neighbours.
 * 3. Structure features: each beat's recurrences as a row over lags, blurred, so a beat is
 *    described by where its music comes back rather than by its chord.
 * 4. Boundaries where checkerboard novelty on the structure features peaks, then moved by up to
 *    `refine` beats to the strongest chord change (a small checkerboard on the raw similarity).
 * 5. Labels by repetition: each section takes the label of the earlier section it recurs with most,
 *    when that share of its beats reaches `repeat`; otherwise a new letter, so labels run "A", "B"…
 *    in order of first appearance.
 *
 * Without beats, half-second steps stand in for them (see `segmentBoundaries`).
 */
export function findSections(
  chromagram: Chromagram,
  beats: readonly number[],
  options: SectionOptions = {},
): SectionEstimate[] {
  const { run, neighbours, blur, kernel, threshold, minLength, refine, repeat } = {
    ...SECTION_DEFAULTS,
    ...options,
  };
  const { frames, hop, offset } = chromagram;
  const duration = offset + frames.length * hop;
  if (frames.length === 0 || duration <= 0) return [];

  const { bounds, features } = beatFeatures(chromagram, beats);
  const n = features.length;
  const raw = selfSimilarity(features);
  const matrix = smoothDiagonals(raw, run);
  const rec = recurrence(matrix, neighbours * n);
  const shape = structureFeatures(rec, blur);
  const novelty = checkerboardNovelty(n, bandedCosine(shape, 2 * Math.round(kernel)), kernel);
  const change = checkerboardNovelty(n, (i, j) => raw[i]?.[j] ?? 0, CHANGE_KERNEL);
  const snapped = pickBoundaries(novelty, threshold, minLength).map((b) => snap(change, b, refine));
  const cuts = [0, ...new Set(snapped)].toSorted((a, b) => a - b);
  const spans = cuts.map((start, k) => [start, cuts[k + 1] ?? n] as const);

  const labels: number[] = [];
  let next = 0;
  spans.forEach((span, k) => {
    let best = -1;
    let bestSimilarity = repeat;
    for (let earlier = 0; earlier < k; earlier++) {
      const similarity = sectionSimilarity(rec, spans[earlier] ?? span, span);
      if (similarity >= bestSimilarity) {
        bestSimilarity = similarity;
        best = labels[earlier] ?? -1;
      }
    }
    labels.push(best >= 0 ? best : next++);
  });

  return spans.map(([start, end], k) => ({
    start: bounds[start] ?? 0,
    end: bounds[end] ?? duration,
    label: labelOf(labels[k] ?? 0),
  }));
}

/**
 * Move each inner section boundary to the nearest downbeat when that is at most `maxShift`
 * seconds away (the caller passes half a bar). The start of the first section and the end of
 * the last stay put. Sections left empty are dropped, and the two sections either side of a
 * dropped one merge when they share a label (a section followed by its own repeat stays two).
 */
export function snapToDownbeats(
  sections: readonly SectionEstimate[],
  downbeats: readonly number[],
  maxShift: number,
): SectionEstimate[] {
  if (sections.length < 2 || downbeats.length === 0) return [...sections];
  const nearest = (time: number) => {
    let best = time;
    let gap = maxShift;
    for (const d of downbeats) {
      const distance = Math.abs(d - time);
      if (distance <= gap) {
        gap = distance;
        best = d;
      }
    }
    return best;
  };
  const cuts = sections.map((s, k) => (k === 0 ? s.start : nearest(s.start)));
  const out: SectionEstimate[] = [];
  let dropped = false;
  sections.forEach((section, k) => {
    const start = Math.max(cuts[k] ?? section.start, out.at(-1)?.end ?? -Infinity);
    const end = k === sections.length - 1 ? section.end : (cuts[k + 1] ?? section.end);
    if (end <= start) {
      dropped = true;
      return;
    }
    const last = out.at(-1);
    // A repeat stays a repeat; only neighbours brought together by a dropped section merge.
    if (dropped && last && last.label === section.label) out[out.length - 1] = { ...last, end };
    else out.push({ ...section, start, end });
    dropped = false;
  });
  return out;
}
