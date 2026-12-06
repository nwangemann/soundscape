import type { ChordEstimate, KeyEstimate } from './analysis.ts';
import type { Chord, ChordQuality } from './chord.ts';
import type { Chromagram } from './chroma.ts';
import { romanNumeral, tonalityOf, type KeyOf } from './harmony.ts';
import { pitchClass } from './pitch.ts';

interface Profile {
  readonly major: readonly number[];
  readonly minor: readonly number[];
}

/**
 * Key profiles: how strongly each scale degree (index 0 = tonic) belongs to a major or minor key.
 * Krumhansl–Kessler come from listening experiments (1982); Temperley's are pitch-class counts in
 * the Kostka–Payne textbook corpus (2007).
 */
export const KEY_PROFILES = {
  krumhansl: {
    major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
  },
  temperley: {
    major: [0.748, 0.06, 0.488, 0.082, 0.67, 0.46, 0.096, 0.715, 0.104, 0.366, 0.057, 0.4],
    minor: [0.712, 0.084, 0.474, 0.618, 0.049, 0.46, 0.105, 0.747, 0.404, 0.067, 0.133, 0.33],
  },
} as const satisfies Record<string, Profile>;

export type ProfileName = keyof typeof KEY_PROFILES;

/** Key index 0–23: 0–11 are C…B major, 12–23 are C…B minor. */
export function keyOfIndex(index: number): { tonic: number; mode: 'major' | 'minor' } {
  return { tonic: index % 12, mode: index < 12 ? 'major' : 'minor' };
}

/** Pearson correlation of a chroma vector with all 24 rotated profiles; 0 for a silent vector. */
export function keyCorrelations(chroma: ArrayLike<number>, profile: Profile): Float64Array {
  const out = new Float64Array(24);
  const mean = Array.from({ length: 12 }, (_, i) => chroma[i] ?? 0).reduce((a, b) => a + b, 0) / 12;
  const x = Array.from({ length: 12 }, (_, i) => (chroma[i] ?? 0) - mean);
  const xNorm = Math.hypot(...x);
  if (xNorm < 1e-12) return out;
  [profile.major, profile.minor].forEach((shape, m) => {
    const pMean = shape.reduce((a, b) => a + b, 0) / 12;
    const p = shape.map((v) => v - pMean);
    const pNorm = Math.hypot(...p);
    for (let tonic = 0; tonic < 12; tonic++) {
      let dot = 0;
      for (let i = 0; i < 12; i++) dot += (x[(tonic + i) % 12] ?? 0) * (p[i] ?? 0);
      out[m * 12 + tonic] = dot / (xNorm * pNorm);
    }
  });
  return out;
}

export interface KeyTrackingOptions {
  readonly profile?: ProfileName;
  /** Seconds per decision step. */
  readonly step?: number;
  /** Seconds of context summed around each step. */
  readonly window?: number;
  /** After tracking, settle each segment's mode by which third above the tonic is louder. */
  readonly thirdTest?: boolean;
  /**
   * Cost of changing key, in units of correlation × steps. Higher keeps one key unless another fits
   * clearly better for a long stretch.
   */
  readonly switchCost?: number;
}

export const KEY_DEFAULTS = {
  profile: 'krumhansl',
  step: 1,
  window: 8,
  switchCost: 4,
  thirdTest: true,
} as const satisfies Required<KeyTrackingOptions>;

/**
 * Track the key over time. Chroma is summed over a sliding window around each step and correlated
 * with the 24 key profiles; a Viterbi pass then picks the key sequence with the best total fit
 * minus `switchCost` per change, so brief chromatic chords do not register as modulations.
 * Returns segments covering the whole chromagram.
 */
export function trackKeys(chromagram: Chromagram, options: KeyTrackingOptions = {}): KeyEstimate[] {
  const { profile, step, window, switchCost, thirdTest } = { ...KEY_DEFAULTS, ...options };
  const { frames, hop } = chromagram;
  const duration = frames.length * hop;
  const steps = Math.max(1, Math.round(duration / step));
  const framesPerStep = frames.length / steps;
  const halfWindow = Math.round(window / hop / 2);

  // Prefix sums so each window sum is O(12).
  const prefix: Float64Array[] = [new Float64Array(12)];
  for (const frame of frames) {
    const last = prefix.at(-1) ?? new Float64Array(12);
    prefix.push(last.map((v, i) => v + (frame[i] ?? 0)));
  }
  const emissions = Array.from({ length: steps }, (_, s) => {
    const centre = Math.round((s + 0.5) * framesPerStep);
    const from = Math.max(0, centre - halfWindow);
    const to = Math.min(frames.length, centre + halfWindow);
    const sum = (prefix[to] ?? new Float64Array(12)).map((v, i) => v - (prefix[from]?.[i] ?? 0));
    return keyCorrelations(sum, KEY_PROFILES[profile]);
  });

  // Viterbi over 24 keys.
  let score = Float64Array.from(emissions[0] ?? new Float64Array(24));
  const back: Uint8Array[] = [];
  for (let s = 1; s < steps; s++) {
    let best = 0;
    for (let k = 1; k < 24; k++) if ((score[k] ?? 0) > (score[best] ?? 0)) best = k;
    const from = new Uint8Array(24);
    const next = new Float64Array(24);
    for (let k = 0; k < 24; k++) {
      const stay = score[k] ?? 0;
      const move = (score[best] ?? 0) - switchCost;
      from[k] = stay >= move ? k : best;
      next[k] = Math.max(stay, move) + (emissions[s]?.[k] ?? 0);
    }
    back.push(from);
    score = next;
  }
  let key = 0;
  for (let k = 1; k < 24; k++) if ((score[k] ?? 0) > (score[key] ?? 0)) key = k;
  const path = [key];
  for (let s = back.length - 1; s >= 0; s--) {
    key = back[s]?.[key] ?? key;
    path.push(key);
  }
  path.reverse();

  const segments: KeyEstimate[] = [];
  path.forEach((k, s) => {
    const start = s * step;
    const last = segments.at(-1);
    const { tonic, mode } = keyOfIndex(k);
    if (last && last.tonic === tonic && last.mode === mode) return;
    if (last) segments[segments.length - 1] = { ...last, end: start };
    segments.push({ start, end: duration, tonic, mode });
  });
  return thirdTest ? segments.map((segment) => settleMode(segment, prefix, hop)) : segments;
}

/**
 * Major and minor are told apart by the third above the tonic: keep the tonic the profiles chose
 * and take the mode whose third has more energy in the segment. This fixes modal music such as
 * dorian, whose raised sixth pulls the profile match toward major.
 */
function settleMode(
  segment: KeyEstimate,
  prefix: readonly Float64Array[],
  hop: number,
): KeyEstimate {
  const from = Math.max(0, Math.round(segment.start / hop));
  const to = Math.min(prefix.length - 1, Math.round(segment.end / hop));
  const energy = (pc: number) => (prefix[to]?.[pc] ?? 0) - (prefix[from]?.[pc] ?? 0);
  const minorThird = energy((segment.tonic + 3) % 12);
  const majorThird = energy((segment.tonic + 4) % 12);
  if (minorThird === majorThird) return segment;
  return { ...segment, mode: minorThird > majorThird ? 'minor' : 'major' };
}

export interface ChordKeyOptions {
  readonly profile?: ProfileName;
  /** Weight of the key profile's correlation with the segment's chroma. */
  readonly profileWeight?: number;
  /** Weight of the share of chord time that is diatonic in the candidate key. */
  readonly diatonicWeight?: number;
  /** Weight of the share of chord time spent on the candidate's tonic triad. */
  readonly tonicWeight?: number;
  /** Bonus when the segment's last chord is the candidate's tonic triad. */
  readonly endingWeight?: number;
  /**
   * Also weigh the key of each major or minor chord heard (C major for a C chord), not only the
   * tracked key's neighbours. A profile can land a third away (C major read as E minor), where no
   * neighbour is the right key.
   */
  readonly chordKeys?: boolean;
  /**
   * With `chordKeys`, the share of chord time on the tracked key's own tonic triad from which the
   * chord keys are left out. A modal vamp (D dorian's Dm–G) would otherwise read as ii–V of G.
   */
  readonly chordKeysTonicShare?: number;
  /**
   * Score lead over the best other neighbouring key that counts as full confidence. It does not
   * change which key is chosen.
   */
  readonly confidenceMargin?: number;
}

export const CHORD_KEY_DEFAULTS = {
  profile: 'krumhansl',
  profileWeight: 0.5,
  diatonicWeight: 1,
  tonicWeight: 1,
  endingWeight: 0.1,
  chordKeys: true,
  chordKeysTonicShare: 0.4,
  confidenceMargin: 0.5,
} as const satisfies Required<ChordKeyOptions>;

/** The key a chord of each quality would be the tonic of, for `chordKeys`. */
const TRIAD_TONALITY: Partial<Record<ChordQuality, KeyOf['tonality']>> = {
  maj: 'major',
  maj7: 'major',
  min: 'minor',
  min7: 'minor',
};

/** The keys a profile most often confuses with `key`: itself, relative, a fifth up and down, parallel. */
export function neighbourKeys(key: KeyOf): KeyOf[] {
  const relative: KeyOf =
    key.tonality === 'major'
      ? { tonic: pitchClass(key.tonic + 9), tonality: 'minor' }
      : { tonic: pitchClass(key.tonic + 3), tonality: 'major' };
  return [
    key,
    relative,
    { tonic: pitchClass(key.tonic + 7), tonality: key.tonality },
    { tonic: pitchClass(key.tonic + 5), tonality: key.tonality },
    { tonic: key.tonic, tonality: key.tonality === 'major' ? 'minor' : 'major' },
  ];
}

/**
 * Re-decide each key segment's tonic from the chords in it. A pitch profile summed over a short
 * ii–V or IV–I loop fits the neighbouring keys almost as well as the true one; the chords tell
 * them apart. Each segment's key and its neighbours are scored by profile fit, the share of chord
 * time that is diatonic, the share on the tonic triad, and whether the last chord is the tonic,
 * and the best one wins. Segment boundaries are kept. Segments without major or minor chords are
 * left as they are; neighbours that end up in the same key are merged.
 *
 * Each segment also gets a `confidence`, 0–1: the winning key's score lead over the best other
 * neighbour, divided by `confidenceMargin` and clamped (for a segment without chords, the lead in
 * profile fit alone). A low value means a relative, fifth-related or parallel key fits nearly as
 * well. Merged segments average their confidence by length.
 */
export function refineKeysWithChords(
  segments: readonly KeyEstimate[],
  chromagram: Chromagram,
  chords: readonly ChordEstimate[],
  options: ChordKeyOptions = {},
): KeyEstimate[] {
  const {
    profile,
    profileWeight,
    diatonicWeight,
    tonicWeight,
    endingWeight,
    chordKeys,
    chordKeysTonicShare,
    confidenceMargin,
  } = { ...CHORD_KEY_DEFAULTS, ...options };
  const { frames, hop } = chromagram;
  const refined = segments.map((segment): KeyEstimate => {
    const inside = chords.filter(
      (c): c is ChordEstimate & { chord: Chord } =>
        c.chord !== null &&
        c.end > segment.start &&
        c.start < segment.end &&
        romanNumeral(c.chord, { tonic: 0, tonality: 'major' }) !== undefined,
    );
    const total = inside.reduce((sum, c) => sum + c.end - c.start, 0);
    const from = Math.max(0, Math.round(segment.start / hop));
    const to = Math.min(frames.length, Math.round(segment.end / hop));
    const sum = new Float64Array(12);
    for (let f = from; f < to; f++) {
      for (let i = 0; i < 12; i++) sum[i] = (sum[i] ?? 0) + (frames[f]?.[i] ?? 0);
    }
    const fit = keyCorrelations(sum, KEY_PROFILES[profile]);

    // Without chords only the profile term is scored, and the tracked key is kept.
    const score = (key: KeyOf) => {
      const profileScore =
        profileWeight * (fit[(key.tonality === 'major' ? 0 : 12) + key.tonic] ?? 0);
      if (inside.length === 0) return profileScore;
      let diatonic = 0;
      let tonic = 0;
      for (const c of inside) {
        const numeral = romanNumeral(c.chord, key);
        if (numeral?.function !== 'diatonic') continue;
        diatonic += c.end - c.start;
        if (numeral.numeral === 'I' || numeral.numeral === 'i') tonic += c.end - c.start;
      }
      const last = inside.at(-1);
      const ending = last && romanNumeral(last.chord, key)?.numeral;
      const endsHome = ending === 'I' || ending === 'i' ? 1 : 0;
      return (
        profileScore +
        (diatonicWeight * diatonic) / total +
        (tonicWeight * tonic) / total +
        endingWeight * endsHome
      );
    };
    const tracked = { tonic: segment.tonic, tonality: tonalityOf(segment.mode) };
    const candidates = neighbourKeys(tracked);
    // A tracked key whose tonic triad fills `chordKeysTonicShare` of the chord time is not a
    // third away from the truth: keep the candidates to its neighbours. Otherwise a modal vamp such as D dorian's i–IV (Dm–G) reads
    // as ii–V in G major, where both chords are diatonic.
    const home = tracked.tonality === 'major' ? 'I' : 'i';
    const tonicTime = inside
      .filter((c) => romanNumeral(c.chord, tracked)?.numeral === home)
      .reduce((time, c) => time + c.end - c.start, 0);
    if (chordKeys && tonicTime < chordKeysTonicShare * total) {
      for (const c of inside) {
        const tonality = TRIAD_TONALITY[c.chord.quality];
        if (!tonality) continue;
        if (!candidates.some((k) => k.tonic === c.chord.root && k.tonality === tonality))
          candidates.push({ tonic: c.chord.root, tonality });
      }
    }
    const scored = candidates.map((key) => ({ key, score: score(key) }));
    let best = scored[0] ?? { key: tracked, score: 0 };
    if (inside.length > 0) for (const s of scored) if (s.score > best.score) best = s;
    // Confidence: the winner's lead over the best other neighbour, scaled so `confidenceMargin`
    // reads as 1. These neighbours are the keys a key finder most often confuses.
    const runnerUp = scored
      .filter((s) => s !== best)
      .reduce<(typeof scored)[number] | undefined>(
        (a, s) => (!a || s.score > a.score ? s : a),
        undefined,
      );
    const lead = runnerUp ? (best.score - runnerUp.score) / confidenceMargin : Number.NaN;
    const confidence = Number.isFinite(lead) ? Math.min(1, Math.max(0, lead)) : 0;
    const rival = runnerUp && { tonic: runnerUp.key.tonic, mode: runnerUp.key.tonality };
    if (inside.length === 0) return { ...segment, confidence, ...(rival && { rival }) };
    return {
      ...segment,
      tonic: best.key.tonic,
      mode: best.key.tonality,
      confidence,
      ...(rival && { rival }),
    };
  });
  // Neighbours that now share a key become one segment, with confidence averaged by length.
  const merged: KeyEstimate[] = [];
  for (const segment of refined) {
    const last = merged.at(-1);
    if (last && last.tonic === segment.tonic && last.mode === segment.mode) {
      const before = last.end - last.start;
      const after = segment.end - segment.start;
      const confidence =
        ((last.confidence ?? 0) * before + (segment.confidence ?? 0) * after) / (before + after);
      // The rival of the longer part stands for the whole.
      const rival = after > before ? segment.rival : last.rival;
      merged[merged.length - 1] = {
        ...last,
        end: segment.end,
        confidence,
        ...(rival && { rival }),
      };
    } else merged.push(segment);
  }
  return merged;
}
