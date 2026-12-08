// Compound feel: a beat of three subdivisions (12/8, 6/8, a triplet feel) that the tempo comb read
// as two beats in its place, three halves of the real tempo (ADR 0028). The onsets decide: a
// compound beat puts its accents every third half-beat of the tracked beats. Uses the onset
// envelope as it is; nothing here is mirrored in the native port.
import type { OnsetEnvelope } from './onset.ts';
import { groupLead, halfBeatGrid } from './phase.ts';

export interface CompoundOptions {
  /** How far the accents must favour every third half-beat (a t-like statistic) before switching. */
  readonly threshold?: number;
  /**
   * Most half-beats the statistic may count, about the longest take it was tuned on. A longer song
   * is scored as if it were this long, so a weak pattern cannot pass on length alone.
   */
  readonly maxPoints?: number;
}

export const COMPOUND_DEFAULTS = { threshold: 3, maxPoints: 192 } as const;

/** Fewer beats than this leave too few half-beats to compare. */
const MIN_BEATS = 8;
/** Onset strength at a grid point is the peak within this many envelope frames each side (~20 ms). */
const REACH = 2;

export interface CompoundBeat {
  /** The beats: every third half-beat when the feel is compound, otherwise as given. */
  readonly beats: number[];
  readonly compound: boolean;
  /** There were enough beats to compare; with fewer, `compound` is false untested. */
  readonly tested: boolean;
  /** The statistic for the best of the three phases; above `threshold` means compound. */
  readonly evidence: number;
}

/**
 * Lay a half-beat grid over the tracked beats and take the onset strength at each point. For each
 * of the three phases of a beat every third half-beat, compare the points on it with the rest
 * (`groupLead`), scaled down when there are more than `maxPoints` points. When the best phase
 * scores above `threshold`, the beat is three of the tracked half-beats long and the beats move to
 * that phase: the tempo becomes two thirds of the tracked one.
 */
export function correctCompoundBeat(
  onsets: OnsetEnvelope,
  beats: readonly number[],
  options: CompoundOptions = {},
): CompoundBeat {
  const { threshold, maxPoints } = { ...COMPOUND_DEFAULTS, ...options };
  if (beats.length < MIN_BEATS) {
    return { beats: [...beats], compound: false, tested: false, evidence: 0 };
  }
  const grid = halfBeatGrid(beats);
  const strength = grid.map((time) => onsetPeak(onsets, time));
  const scale = Math.sqrt(Math.min(grid.length, maxPoints) / grid.length);
  const leads = [0, 1, 2].map((phase) => scale * groupLead(strength, (i) => i % 3 === phase));
  const evidence = Math.max(...leads);
  const phase = leads.indexOf(evidence);
  return evidence > threshold
    ? { beats: grid.filter((_, i) => i % 3 === phase), compound: true, tested: true, evidence }
    : { beats: [...beats], compound: false, tested: true, evidence };
}

/** The strongest onset value within `REACH` frames of `time`. */
function onsetPeak({ values, hop }: OnsetEnvelope, time: number): number {
  const centre = Math.round(time / hop);
  let peak = Number.NEGATIVE_INFINITY;
  for (let i = Math.max(0, centre - REACH); i <= Math.min(values.length - 1, centre + REACH); i++)
    peak = Math.max(peak, values[i] ?? peak);
  return Number.isFinite(peak) ? peak : 0;
}
