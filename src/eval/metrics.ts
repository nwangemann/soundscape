import type { SectionEstimate, Analysis, ChordEstimate, KeyEstimate } from '../core/analysis.ts';
import type { Chord } from '../core/chord.ts';
import {
  findCadences,
  labelNumerals,
  phraseEndsOf,
  type CadenceEstimate,
  type NumeralEstimate,
} from '../core/harmony.ts';
import type { Mode } from '../core/mode.ts';
import { pitchClass } from '../core/pitch.ts';
import type { GroundTruth } from '../testset/score.ts';

interface Span<T> {
  readonly start: number;
  readonly end: number;
  readonly value: T;
}

/**
 * Walk the time from `from` to `to` in pieces where both span lists are constant, calling `visit`
 * with each piece's length and the value of each list there (undefined where a list has a gap).
 */
export function overlay<A, B>(
  a: readonly Span<A>[],
  b: readonly Span<B>[],
  from: number,
  to: number,
  visit: (length: number, a: A | undefined, b: B | undefined) => void,
): void {
  const cuts = new Set([from, to]);
  for (const s of [...a, ...b]) {
    for (const t of [s.start, s.end]) if (t > from && t < to) cuts.add(t);
  }
  const times = [...cuts].toSorted((x, y) => x - y);
  const at = <T>(spans: readonly Span<T>[], t: number) =>
    spans.find((s) => s.start <= t && t < s.end)?.value;
  for (let i = 0; i + 1 < times.length; i++) {
    const start = times[i] ?? 0;
    const end = times[i + 1] ?? 0;
    const middle = (start + end) / 2;
    visit(end - start, at(a, middle), at(b, middle));
  }
}

// ---------- Key ----------

export type KeyRelation =
  'exact' | 'fifth-above' | 'fifth-below' | 'relative' | 'parallel' | 'other' | 'missing';

/** Major or minor for scoring: lydian and mixolydian count as major, the other modes as minor. */
export function majorOrMinor(mode: Mode): 'major' | 'minor' {
  return mode === 'major' || mode === 'lydian' || mode === 'mixolydian' ? 'major' : 'minor';
}

interface SimpleKey {
  readonly tonic: number;
  readonly mode: 'major' | 'minor';
}

/** How an estimated key relates to the reference key. */
export function keyRelation(reference: SimpleKey, estimate: SimpleKey | undefined): KeyRelation {
  if (estimate === undefined) return 'missing';
  const up = pitchClass(estimate.tonic - reference.tonic);
  if (estimate.mode === reference.mode) {
    if (up === 0) return 'exact';
    if (up === 7) return 'fifth-above';
    if (up === 5) return 'fifth-below';
    return 'other';
  }
  if (up === 0) return 'parallel';
  if (reference.mode === 'major' ? up === 9 : up === 3) return 'relative';
  return 'other';
}

/** MIREX key weights: exact 1, a fifth above 0.5, relative 0.3, parallel 0.2, anything else 0. */
export const MIREX_KEY_WEIGHT: Readonly<Record<KeyRelation, number>> = {
  exact: 1,
  'fifth-above': 0.5,
  'fifth-below': 0,
  relative: 0.3,
  parallel: 0.2,
  other: 0,
  missing: 0,
};

const CLOSE: ReadonlySet<KeyRelation> = new Set([
  'exact',
  'fifth-above',
  'fifth-below',
  'relative',
]);

export interface KeyScore {
  /** Seconds of music scored (the span of the reference keys). */
  readonly seconds: number;
  /** Time-weighted MIREX score, 0–1. */
  readonly mirex: number;
  /** Share of time in exactly the right key. */
  readonly exact: number;
  /** Share of time in the right key, a fifth either way, or the relative key. */
  readonly close: number;
  readonly relations: Readonly<Partial<Record<KeyRelation, number>>>;
  /** Exact-key accuracy by the estimate's confidence; absent when the estimates carry none. */
  readonly byConfidence?: readonly ConfidenceBin[];
}

function simple(k: { tonic: number; mode: Mode }): SimpleKey {
  return { tonic: k.tonic, mode: majorOrMinor(k.mode) };
}

// ---------- Confidence ----------

/** Upper edges of the confidence bins: [0, 0.25), [0.25, 0.5), [0.5, 0.75), [0.75, 1]. */
export const CONFIDENCE_EDGES = [0.25, 0.5, 0.75, 1] as const;

/** Scored seconds whose estimate had a confidence in one bin, and how many of them were right. */
export interface ConfidenceBin {
  readonly seconds: number;
  readonly correct: number;
}

function emptyBins(): { seconds: number; correct: number }[] {
  return CONFIDENCE_EDGES.map(() => ({ seconds: 0, correct: 0 }));
}

function addToBin(
  bins: { seconds: number; correct: number }[],
  confidence: number,
  length: number,
  right: boolean,
): void {
  const index = CONFIDENCE_EDGES.findIndex((edge) => confidence < edge);
  const bin = bins[index === -1 ? bins.length - 1 : index];
  if (!bin) return;
  bin.seconds += length;
  if (right) bin.correct += length;
}

/** Add up bins from several pieces. */
export function poolBins(lists: readonly (readonly ConfidenceBin[])[]): ConfidenceBin[] {
  const out = emptyBins();
  for (const list of lists) {
    list.forEach((bin, i) => {
      const total = out[i];
      if (!total) return;
      total.seconds += bin.seconds;
      total.correct += bin.correct;
    });
  }
  return out;
}

/** Score estimated keys against the reference, second by second, in major/minor terms. */
export function scoreKeys(truth: GroundTruth, estimates: readonly KeyEstimate[]): KeyScore {
  const reference = truth.keys.map((k) => ({ start: k.start, end: k.end, value: simple(k) }));
  const estimated = estimates.map((k) => ({
    start: k.start,
    end: k.end,
    value: { ...simple(k), confidence: k.confidence },
  }));
  const from = truth.keys[0]?.start ?? 0;
  const to = truth.keys.at(-1)?.end ?? 0;

  const bins = emptyBins();
  const relations: Partial<Record<KeyRelation, number>> = {};
  let seconds = 0;
  overlay(reference, estimated, from, to, (length, ref, est) => {
    if (ref === undefined) return;
    const relation = keyRelation(ref, est);
    relations[relation] = (relations[relation] ?? 0) + length;
    seconds += length;
    if (est?.confidence !== undefined) addToBin(bins, est.confidence, length, relation === 'exact');
  });
  const share = (pick: (r: KeyRelation) => number) =>
    seconds === 0
      ? 0
      : Object.entries(relations).reduce((sum, [r, t]) => sum + pick(r as KeyRelation) * t, 0) /
        seconds;
  return {
    seconds,
    mirex: share((r) => MIREX_KEY_WEIGHT[r]),
    exact: share((r) => (r === 'exact' ? 1 : 0)),
    close: share((r) => (CLOSE.has(r) ? 1 : 0)),
    relations,
    ...(estimates.some((k) => k.confidence !== undefined) && { byConfidence: bins }),
  };
}

// ---------- Chords ----------

/**
 * Reduce a chord to the major/minor vocabulary the way MIREX "MajMin" does: triads and sevenths
 * built on a major or minor triad keep their root and third; "N" stays "N"; anything else
 * (diminished, augmented, suspended) is outside the vocabulary.
 */
export function majMin(chord: Chord | null): string | undefined {
  if (chord === null) return 'N';
  switch (chord.quality) {
    case 'maj':
    case '7':
    case 'maj7':
      return `${chord.root}:maj`;
    case 'min':
    case 'min7':
      return `${chord.root}:min`;
    default:
      return undefined;
  }
}

export interface ChordScore {
  /** Seconds where the reference chord is in the major/minor vocabulary (including "N"). */
  readonly seconds: number;
  /** Weighted chord symbol recall on major/minor: share of those seconds labelled correctly. */
  readonly majMin: number;
  /** Share of all seconds with the right root (or "N" where there is no chord). */
  readonly root: number;
  /** Seconds where the reference is outside the vocabulary and so not scored for majMin. */
  readonly excluded: number;
  /** MajMin accuracy by the estimate's confidence; absent when the estimates carry none. */
  readonly byConfidence?: readonly ConfidenceBin[];
}

/** Reference chords as spans over the whole file, with "N" before, between gaps and after. */
function referenceChords(truth: GroundTruth): Span<Chord | null>[] {
  const spans: Span<Chord | null>[] = [];
  let time = 0;
  for (const c of truth.chords) {
    if (c.start > time) spans.push({ start: time, end: c.start, value: null });
    spans.push({ start: c.start, end: c.end, value: { root: c.root, quality: c.quality } });
    time = c.end;
  }
  if (truth.duration > time) spans.push({ start: time, end: truth.duration, value: null });
  return spans;
}

/** Score estimated chords over the whole file; time the estimate leaves uncovered counts as "N". */
export function scoreChords(truth: GroundTruth, estimates: readonly ChordEstimate[]): ChordScore {
  const estimated = estimates.map((c) => ({ start: c.start, end: c.end, value: c }));
  const bins = emptyBins();
  let seconds = 0;
  let correct = 0;
  let rootCorrect = 0;
  let excluded = 0;
  overlay(referenceChords(truth), estimated, 0, truth.duration, (length, ref, est) => {
    const reference = ref ?? null;
    const estimate = est?.chord ?? null;
    if (reference === null ? estimate === null : reference.root === estimate?.root) {
      rootCorrect += length;
    }
    const wanted = majMin(reference);
    if (wanted === undefined) {
      excluded += length;
      return;
    }
    seconds += length;
    const right = majMin(estimate) === wanted;
    if (right) correct += length;
    if (est?.confidence !== undefined) addToBin(bins, est.confidence, length, right);
  });
  return {
    seconds,
    majMin: seconds === 0 ? 0 : correct / seconds,
    root: truth.duration === 0 ? 0 : rootCorrect / truth.duration,
    excluded,
    ...(estimates.some((c) => c.confidence !== undefined) && { byConfidence: bins }),
  };
}

// ---------- Roman numerals and cadences ----------

/**
 * Reference numerals: the true chords named in the true keys by the same rules the analysis uses,
 * so this measures how far key and chord errors carry into the numerals. That the rules name
 * the written numerals is checked by unit tests.
 */
export function referenceNumerals(truth: GroundTruth): NumeralEstimate[] {
  const chords = truth.chords.map((c) => ({
    start: c.start,
    end: c.end,
    chord: { root: c.root, quality: c.quality },
  }));
  return labelNumerals(chords, truth.keys);
}

export interface NumeralScore {
  /** Seconds covered by a reference numeral. */
  readonly seconds: number;
  /** Share of those seconds where the estimated numeral (and so its key-relative reading) matches. */
  readonly accuracy: number;
}

const numeralSpan = (n: NumeralEstimate) => ({ start: n.start, end: n.end, value: n.numeral });

export function scoreNumerals(
  truth: GroundTruth,
  estimates: readonly NumeralEstimate[],
): NumeralScore {
  let seconds = 0;
  let correct = 0;
  overlay(
    referenceNumerals(truth).map(numeralSpan),
    estimates.map(numeralSpan),
    0,
    truth.duration,
    (length, ref, est) => {
      if (ref === undefined) return;
      seconds += length;
      if (est === ref) correct += length;
    },
  );
  return { seconds, accuracy: seconds === 0 ? 0 : correct / seconds };
}

/** A detected cadence within this many seconds of a reference cadence of the same type is a hit. */
export const CADENCE_WINDOW = 0.25;

export interface CadenceScore {
  readonly hits: number;
  readonly reference: number;
  readonly estimated: number;
}

/**
 * Reference cadences: the reference numerals read against the true phrase ends, else the true
 * sections, else as one phrase.
 */
export const referenceCadences = (truth: GroundTruth) =>
  findCadences(referenceNumerals(truth), truth.phrases ?? phraseEndsOf(truth.sections), {
    exact: true,
  });

/** Match cadences one to one by type, greedily in time, within the window. */
export function scoreCadences(
  truth: GroundTruth,
  estimates: readonly CadenceEstimate[],
): CadenceScore {
  const reference = referenceCadences(truth);
  const used = new Set<number>();
  let hits = 0;
  for (const cadence of estimates) {
    const match = reference.findIndex(
      (r, i) =>
        !used.has(i) &&
        r.type === cadence.type &&
        Math.abs(r.time - cadence.time) <= CADENCE_WINDOW,
    );
    if (match >= 0) {
      used.add(match);
      hits++;
    }
  }
  return { hits, reference: reference.length, estimated: estimates.length };
}

// ---------- Tempo ----------

/** Allowed relative tempo error for a tempo to count as right (the go/no-go gate uses 4%). */
export const TEMPO_TOLERANCE = 0.04;

export interface TempoScore {
  readonly estimate: number;
  /** |estimate − reference| / reference. */
  readonly error: number;
  readonly correct: boolean;
  /** Right within the tolerance at the reference tempo, or at double, half, triple or a third of it. */
  readonly correctAnyOctave: boolean;
}

export function scoreTempo(truth: GroundTruth, estimate: number): TempoScore {
  const error = Math.abs(estimate - truth.bpm) / truth.bpm;
  const near = (factor: number) =>
    Math.abs(estimate - truth.bpm * factor) / (truth.bpm * factor) <= TEMPO_TOLERANCE;
  return {
    estimate,
    error,
    correct: error <= TEMPO_TOLERANCE,
    correctAnyOctave: [1, 2, 0.5, 3, 1 / 3].some(near),
  };
}

// ---------- Beats ----------

/** A detected beat within this many seconds of a reference beat is a hit (the MIREX window). */
export const BEAT_WINDOW = 0.07;

export interface BeatScore {
  readonly precision: number;
  readonly recall: number;
  /** Harmonic mean of precision and recall. */
  readonly fMeasure: number;
}

/** Match detected beats to reference beats one to one, greedily in time, within ±70 ms. */
export function scoreBeats(reference: readonly number[], estimate: readonly number[]): BeatScore {
  let hits = 0;
  let r = 0;
  for (const beat of estimate) {
    while (r < reference.length && (reference[r] ?? 0) < beat - BEAT_WINDOW) r++;
    if (r < reference.length && Math.abs((reference[r] ?? 0) - beat) <= BEAT_WINDOW) {
      hits++;
      r++;
    }
  }
  const precision = estimate.length === 0 ? 0 : hits / estimate.length;
  const recall = reference.length === 0 ? 0 : hits / reference.length;
  const fMeasure = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, fMeasure };
}

/**
 * How detected beats relate to the reference: on it, between its beats ("offbeat"), or at another
 * metrical level. `double` is twice the tempo, `half` half of it (either phase), `threeHalves` three
 * beats in the time of two (a triplet feel counted in twos), `twoThirds` two in the time of three.
 * `other` when no level reaches half the beats.
 */
export type BeatLevel =
  'right' | 'offbeat' | 'double' | 'half' | 'threeHalves' | 'twoThirds' | 'other';

export const BEAT_LEVELS: readonly BeatLevel[] = [
  'right',
  'offbeat',
  'double',
  'half',
  'threeHalves',
  'twoThirds',
  'other',
];

export interface BeatLevelScore {
  readonly level: BeatLevel;
  /** Beat F against the reference moved to that level and phase: high when only the level is wrong. */
  readonly fAnyLevel: number;
}

/**
 * Reference beat times at fractional beat positions, from `start` in steps of `step` beats, linearly
 * interpolated between the reference beats (so a reference with a drifting tempo stays aligned).
 */
function beatsAt(reference: readonly number[], start: number, step: number): number[] {
  const times: number[] = [];
  for (let position = start; position <= reference.length - 1 + 1e-9; position += step) {
    const i = Math.min(Math.floor(position), reference.length - 2);
    const f = position - i;
    times.push((reference[i] ?? 0) * (1 - f) + (reference[i + 1] ?? 0) * f);
  }
  return times;
}

/** How far, as a log ratio, the detected beat spacing may be from a level's (about ±15%). */
const LEVEL_SPACING_TOLERANCE = 0.15;

function medianInterval(times: readonly number[]): number {
  const gaps = times.slice(1).map((t, i) => t - (times[i] ?? 0));
  gaps.sort((a, b) => a - b);
  return gaps[gaps.length >> 1] ?? Number.NaN;
}

/**
 * Score the beats against the reference at each metrical level and phase whose spacing matches
 * the detected beats', and name the level that fits best (ties go to `right`, then in
 * `BEAT_LEVELS` order). A level must reach F 0.5 to be named.
 */
export function scoreBeatLevel(
  reference: readonly number[],
  estimate: readonly number[],
): BeatLevelScore {
  if (reference.length < 2) return { level: 'other', fAnyLevel: 0 };
  const variants: readonly (readonly [BeatLevel, number, number])[] = [
    ['right', 0, 1],
    ['offbeat', 0.5, 1],
    ['double', 0, 0.5],
    ['half', 0, 2],
    ['half', 1, 2],
    ['threeHalves', 0, 2 / 3],
    ['threeHalves', 1 / 3, 2 / 3],
    ['twoThirds', 0, 1.5],
    ['twoThirds', 0.5, 1.5],
    ['twoThirds', 1, 1.5],
  ];
  // Only levels whose beat spacing matches the detected beats' are tried, so a tracker that slips
  // between beat and offbeat at the right tempo is not read as double tempo.
  const ratio = medianInterval(estimate) / medianInterval(reference);
  let best: BeatLevelScore = { level: 'other', fAnyLevel: 0 };
  for (const [level, start, step] of variants) {
    if (Math.abs(Math.log(ratio / step)) > LEVEL_SPACING_TOLERANCE) continue;
    const target = level === 'right' ? reference : beatsAt(reference, start, step);
    const f = scoreBeats(target, estimate).fMeasure;
    if (f > best.fAnyLevel) best = { level, fAnyLevel: f };
  }
  return best.fAnyLevel >= 0.5 ? best : { level: 'other', fAnyLevel: best.fAnyLevel };
}

// ---------- Sections ----------

/** Boundary tolerances in seconds: a tight one (a beat or so) and the usual loose one. */
export const SECTION_WINDOWS = [0.5, 3] as const;
/** Frame step for the pairwise label comparison, in seconds. */
export const SECTION_FRAME = 0.1;

export interface SectionScore {
  /** Boundary F-measure at ±0.5 s and at ±3 s, over the boundaries between sections. */
  readonly boundaryF: readonly [number, number];
  /**
   * Pairwise label F-measure: over all pairs of moments in the reference's span, how well "same
   * label" in the estimate agrees with "same label" in the reference, whatever the labels are called.
   */
  readonly pairwiseF: number;
  /** Reference sections. */
  readonly reference: number;
}

const harmonic = (p: number, r: number) => (p + r === 0 ? 0 : (2 * p * r) / (p + r));

/** One-to-one greedy matches of sorted times within `window`. */
function matches(reference: readonly number[], estimate: readonly number[], window: number) {
  let hits = 0;
  let r = 0;
  for (const time of estimate) {
    while (r < reference.length && (reference[r] ?? 0) < time - window) r++;
    if (r < reference.length && Math.abs((reference[r] ?? 0) - time) <= window) {
      hits++;
      r++;
    }
  }
  return hits;
}

const labelAt = (sections: readonly { start: number; end: number; label: string }[], t: number) =>
  sections.find((s) => s.start <= t && t < s.end)?.label;

/** The starts of every section after the first. */
const inner = (list: readonly { start: number }[]) => list.slice(1).map((s) => s.start);
const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
/** Pairs of frames sharing a count's key: n choose 2, summed. */
const pairs = (map: Map<string, number>) =>
  [...map.values()].reduce((sum, n) => sum + (n * (n - 1)) / 2, 0);

/**
 * Score a section analysis against the reference form. Boundaries are the starts of every section
 * after the first, so the trivial start and end of the music are not counted. Labels are compared
 * pairwise on 0.1 s frames, so "A/B" matches "verse/chorus" when the same parts repeat.
 */
export function scoreSections(
  reference: readonly { start: number; end: number; label: string }[],
  estimate: readonly SectionEstimate[],
): SectionScore {
  const refBounds = inner(reference);
  const estBounds = inner(estimate);
  const boundaryF = SECTION_WINDOWS.map((window) => {
    const hits = matches(refBounds, estBounds, window);
    return harmonic(
      estBounds.length === 0 ? 0 : hits / estBounds.length,
      refBounds.length === 0 ? 0 : hits / refBounds.length,
    );
  }) as unknown as [number, number];

  // Counts of frames by reference label, by estimated label and by both; pairs follow from them.
  const start = reference[0]?.start ?? 0;
  const end = reference.at(-1)?.end ?? 0;
  const byRef = new Map<string, number>();
  const byEst = new Map<string, number>();
  const byBoth = new Map<string, number>();
  for (let t = start + SECTION_FRAME / 2; t < end; t += SECTION_FRAME) {
    const ref = labelAt(reference, t);
    if (ref === undefined) continue;
    const est = labelAt(estimate, t) ?? '\u0000none';
    bump(byRef, ref);
    bump(byEst, est);
    bump(byBoth, `${ref}\u0000${est}`);
  }
  const same = pairs(byBoth);
  const pairwiseF = harmonic(
    pairs(byEst) === 0 ? 0 : same / pairs(byEst),
    pairs(byRef) === 0 ? 0 : same / pairs(byRef),
  );
  return { boundaryF, pairwiseF, reference: reference.length };
}

// ---------- One piece ----------

export interface PieceScore {
  readonly key?: KeyScore;
  readonly chords?: ChordScore;
  readonly numerals?: NumeralScore;
  readonly cadences?: CadenceScore;
  readonly tempo?: TempoScore;
  readonly beats?: BeatScore;
  /** Which metrical level and phase the beats sit at; scored wherever `beats` is. */
  readonly beatLevel?: BeatLevelScore;
  /** Bar starts, matched as beats are. */
  readonly downbeats?: BeatScore;
  /** Beats per bar; scored only where the tempo is right, since at double tempo it means something else. */
  readonly meter?: MeterScore;
  /** The reported feel, where the beat can be heard; `correct` only where the truth has a feel. */
  readonly feel?: FeelScore;
  readonly sections?: SectionScore;
}

export interface FeelScore {
  readonly estimate: 'simple' | 'compound';
  readonly correct?: boolean;
}

export interface MeterScore {
  readonly estimate: number;
  readonly correct: boolean;
}

/**
 * Score whatever parts an analysis provides; missing parts stay unscored. Tempo, beats, downbeats
 * and meter are only scored where the beat can be heard, and meter only where the tempo is right.
 */
export function scorePiece(truth: GroundTruth, analysis: Analysis): PieceScore {
  const tempo =
    truth.beatAudible && analysis.tempo !== undefined
      ? scoreTempo(truth, analysis.tempo)
      : undefined;
  const bars = truth.beatAudible && truth.downbeats.length > 0;
  return {
    ...(analysis.keys && { key: scoreKeys(truth, analysis.keys) }),
    ...(analysis.chords && { chords: scoreChords(truth, analysis.chords) }),
    ...(analysis.numerals && { numerals: scoreNumerals(truth, analysis.numerals) }),
    ...(analysis.cadences && { cadences: scoreCadences(truth, analysis.cadences) }),
    ...(tempo && { tempo }),
    ...(truth.beatAudible &&
      truth.beats.length > 0 &&
      analysis.beats !== undefined && {
        beats: scoreBeats(truth.beats, analysis.beats),
        beatLevel: scoreBeatLevel(truth.beats, analysis.beats),
      }),
    ...(bars &&
      analysis.downbeats !== undefined && {
        downbeats: scoreBeats(truth.downbeats, analysis.downbeats),
      }),
    ...(bars &&
      analysis.downbeats !== undefined &&
      analysis.beatsPerBar !== undefined &&
      tempo?.correct && {
        meter: {
          estimate: analysis.beatsPerBar,
          correct: analysis.beatsPerBar === truth.beatsPerBar,
        },
      }),
    ...(truth.beatAudible &&
      analysis.feel !== undefined && {
        feel: {
          estimate: analysis.feel,
          ...(truth.feel !== undefined && { correct: analysis.feel === truth.feel }),
        },
      }),
    ...(truth.sections &&
      analysis.sections && { sections: scoreSections(truth.sections, analysis.sections) }),
  };
}

// ---------- The whole set ----------

export interface Summary {
  readonly pieces: number;
  readonly key?: {
    readonly mirex: number;
    readonly exact: number;
    readonly close: number;
    /** Pooled over the pieces whose estimates carry confidence. */
    readonly byConfidence?: readonly ConfidenceBin[];
  };
  readonly chords?: {
    readonly majMin: number;
    readonly root: number;
    readonly byConfidence?: readonly ConfidenceBin[];
  };
  readonly numerals?: { readonly accuracy: number };
  readonly cadences?: {
    readonly precision: number;
    readonly recall: number;
    readonly fMeasure: number;
    /** Reference cadences in these pieces. */
    readonly reference: number;
  };
  readonly tempo?: {
    readonly correct: number;
    readonly correctAnyOctave: number;
    readonly meanError: number;
    /** Pieces scored for tempo: those with an audible beat. */
    readonly pieces: number;
  };
  readonly beats?: {
    readonly fMeasure: number;
    /** Mean beat F at the best level and phase per piece (an upper bound for level and phase fixes). */
    readonly fAnyLevel: number;
    /** Pieces per beat level. */
    readonly levels: Readonly<Record<BeatLevel, number>>;
    readonly pieces: number;
  };
  /** Mean downbeat F over the pieces scored for downbeats. */
  readonly downbeats?: { readonly fMeasure: number; readonly pieces: number };
  /** Share of pieces with the right beats per bar, over those at the right tempo. */
  readonly meter?: { readonly correct: number; readonly pieces: number };
  /**
   * The feel over pieces with an audible beat that report one: how many read compound, and the
   * share right over those whose truth has a feel (`labelled`).
   */
  readonly feel?: {
    readonly pieces: number;
    readonly compound: number;
    readonly correct?: number;
    readonly labelled: number;
  };
  /** Mean section scores over the pieces annotated with a form. */
  readonly sections?: {
    readonly boundaryF: readonly [number, number];
    readonly pairwiseF: number;
    readonly pieces: number;
  };
}

function weighted<T>(items: T[], weight: (t: T) => number, value: (t: T) => number): number {
  const total = items.reduce((sum, t) => sum + weight(t), 0);
  return total === 0 ? 0 : items.reduce((sum, t) => sum + weight(t) * value(t), 0) / total;
}

function mean<T>(items: T[], value: (t: T) => number): number {
  return items.reduce((sum, t) => sum + value(t), 0) / items.length;
}

/** Precision and recall over all cadences in the set, since most pieces have only a few. */
function pooledCadences(scores: readonly CadenceScore[]) {
  const hits = scores.reduce((sum, c) => sum + c.hits, 0);
  const reference = scores.reduce((sum, c) => sum + c.reference, 0);
  const estimated = scores.reduce((sum, c) => sum + c.estimated, 0);
  const precision = estimated === 0 ? 0 : hits / estimated;
  const recall = reference === 0 ? 0 : hits / reference;
  const fMeasure = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, fMeasure, reference };
}

/** Confidence bins pooled over the scores that have them; nothing when none do. */
function pooled(scores: readonly { byConfidence?: readonly ConfidenceBin[] }[]) {
  const lists = scores.flatMap((s) => (s.byConfidence ? [s.byConfidence] : []));
  return lists.length > 0 ? { byConfidence: poolBins(lists) } : {};
}

/**
 * Combine piece scores. Key and chord shares are weighted by duration, as MIREX does; tempo shares
 * are per piece; cadences are pooled. Key, chords, numerals and cadences are summarised only if every piece has them;
 * tempo, beats, downbeats and meter over the pieces that have them, since pieces without an
 * audible beat (or, for meter, at the wrong tempo) are not scored for them.
 */
export function summarize(scores: readonly PieceScore[]): Summary {
  const all = <T>(pick: (s: PieceScore) => T | undefined): T[] | undefined => {
    const values = scores.map(pick);
    return values.every((v) => v !== undefined) && values.length > 0 ? (values as T[]) : undefined;
  };

  const keys = all((s) => s.key);
  const chords = all((s) => s.chords);
  const numerals = all((s) => s.numerals);
  const cadences = all((s) => s.cadences);
  const tempos = scores.flatMap((s) => (s.tempo ? [s.tempo] : []));
  const beats = scores.flatMap((s) => (s.beats ? [s.beats] : []));
  const beatLevels = scores.flatMap((s) => (s.beatLevel ? [s.beatLevel] : []));
  const levels = Object.fromEntries(
    BEAT_LEVELS.map((level) => [level, beatLevels.filter((b) => b.level === level).length]),
  ) as Record<BeatLevel, number>;
  const downbeats = scores.flatMap((s) => (s.downbeats ? [s.downbeats] : []));
  const meters = scores.flatMap((s) => (s.meter ? [s.meter] : []));
  const feels = scores.flatMap((s) => (s.feel ? [s.feel] : []));
  const labelledFeels = feels.filter((f) => f.correct !== undefined);
  const sections = scores.flatMap((s) => (s.sections ? [s.sections] : []));
  return {
    pieces: scores.length,
    ...(keys && {
      key: {
        mirex: weighted(
          keys,
          (k) => k.seconds,
          (k) => k.mirex,
        ),
        exact: weighted(
          keys,
          (k) => k.seconds,
          (k) => k.exact,
        ),
        close: weighted(
          keys,
          (k) => k.seconds,
          (k) => k.close,
        ),
        ...pooled(keys),
      },
    }),
    ...(chords && {
      chords: {
        majMin: weighted(
          chords,
          (c) => c.seconds,
          (c) => c.majMin,
        ),
        root: weighted(
          chords,
          (c) => c.seconds + c.excluded,
          (c) => c.root,
        ),
        ...pooled(chords),
      },
    }),
    ...(numerals && {
      numerals: {
        accuracy: weighted(
          numerals,
          (n) => n.seconds,
          (n) => n.accuracy,
        ),
      },
    }),
    ...(cadences && { cadences: pooledCadences(cadences) }),
    ...(tempos.length > 0 && {
      tempo: {
        correct: mean(tempos, (t) => (t.correct ? 1 : 0)),
        correctAnyOctave: mean(tempos, (t) => (t.correctAnyOctave ? 1 : 0)),
        meanError: mean(tempos, (t) => t.error),
        pieces: tempos.length,
      },
    }),
    ...(beats.length > 0 && {
      beats: {
        fMeasure: mean(beats, (b) => b.fMeasure),
        fAnyLevel: beatLevels.length > 0 ? mean(beatLevels, (b) => b.fAnyLevel) : 0,
        levels,
        pieces: beats.length,
      },
    }),
    ...(downbeats.length > 0 && {
      downbeats: { fMeasure: mean(downbeats, (b) => b.fMeasure), pieces: downbeats.length },
    }),
    ...(feels.length > 0 && {
      feel: {
        pieces: feels.length,
        compound: feels.filter((f) => f.estimate === 'compound').length,
        labelled: labelledFeels.length,
        ...(labelledFeels.length > 0 && {
          correct: mean(labelledFeels, (f) => (f.correct ? 1 : 0)),
        }),
      },
    }),
    ...(meters.length > 0 && {
      meter: { correct: mean(meters, (m) => (m.correct ? 1 : 0)), pieces: meters.length },
    }),
    ...(sections.length > 0 && {
      sections: {
        boundaryF: [
          mean(sections, (s) => s.boundaryF[0]),
          mean(sections, (s) => s.boundaryF[1]),
        ] as const,
        pairwiseF: mean(sections, (s) => s.pairwiseF),
        pieces: sections.length,
      },
    }),
  };
}
