import type { Audio } from '../core/analysis.ts';
import { CHORD_INTERVALS } from '../core/chord.ts';
import type { GroundTruth, Piece } from '../testset/score.ts';
import { majorOrMinor } from './metrics.ts';

/** A loop cut from a labelled recording, with ground truth timed from the loop's start. */
export interface LoopClip {
  readonly audio: Audio;
  readonly truth: GroundTruth;
}

/**
 * Indexes of the bar lines where loops of `bars` bars start: up to `count` of them, spread evenly
 * over the piece and not overlapping.
 */
export function loopStarts(truth: GroundTruth, bars: number, count: number): number[] {
  const fits = Math.floor((truth.downbeats.length - 1) / bars);
  const take = Math.min(count, fits);
  return Array.from({ length: take }, (_, i) => Math.floor((i * fits) / take) * bars);
}

/**
 * Cut `bars` bars starting at bar line `start`. The shifts move the cut points (seconds, either
 * sign), as a player's taps would; the truth is timed from the actual cut, so beats and bars
 * then start off zero. Undefined when the bars are not all inside the recording.
 */
export function cutLoop(
  audio: Audio,
  truth: GroundTruth,
  start: number,
  bars: number,
  shifts: { readonly startShift?: number; readonly endShift?: number } = {},
): LoopClip | undefined {
  const from = truth.downbeats[start];
  const to = truth.downbeats[start + bars];
  if (from === undefined || to === undefined) return undefined;
  if (to > audio.samples.length / audio.sampleRate + 5e-4) return undefined;
  // A shifted cut stops at the ends of the recording.
  const first = Math.max(0, Math.round((from + (shifts.startShift ?? 0)) * audio.sampleRate));
  const last = Math.min(
    audio.samples.length,
    Math.round((to + (shifts.endShift ?? 0)) * audio.sampleRate),
  );
  if (last <= first) return undefined;
  const origin = first / audio.sampleRate;
  const duration = (last - first) / audio.sampleRate;

  const spans = <T extends { readonly start: number; readonly end: number }>(list: readonly T[]) =>
    list
      .filter((x) => x.end > origin && x.start < origin + duration)
      .map((x) => ({
        ...x,
        start: Math.max(0, x.start - origin),
        end: Math.min(duration, x.end - origin),
      }));
  // Half a millisecond of slack keeps the bar line the cut was made on.
  const times = (list: readonly number[]) =>
    list.filter((t) => t >= from - 5e-4 && t < to - 5e-4).map((t) => t - origin);
  const { sections: _sections, phrases: _phrases, ...rest } = truth;
  return {
    audio: { samples: audio.samples.slice(first, last), sampleRate: audio.sampleRate },
    truth: {
      ...rest,
      id: `${truth.id}@${start}+${bars}`,
      duration,
      beats: times(truth.beats),
      downbeats: times(truth.downbeats),
      keys: spans(truth.keys),
      chords: spans(truth.chords),
    },
  };
}

/** A loop as a player would write it: whole cycles of a piece's opening pattern. */
export interface WrittenLoop {
  /** Bar line the loop starts on. */
  readonly start: number;
  readonly bars: number;
  /** How many times the pattern plays in the loop. */
  readonly cycles: number;
}

/**
 * The loops a piece is written as: its first section's chord pattern when that section repeats,
 * one and two cycles long, starting on the first and on the second cycle. A pattern that does not
 * fill whole bars gives none.
 */
export function writtenLoops(piece: Piece): WrittenLoop[] {
  const [section] = piece.sections;
  const repeat = section?.repeat ?? 1;
  if (!section || repeat < 2) return [];
  const beats = section.chords
    .trim()
    .split(/\s+/)
    .reduce((sum, token) => {
      const [, length] = token.split(':');
      return sum + (length === undefined ? piece.beatsPerBar : Number(length));
    }, 0);
  const bars = beats / piece.beatsPerBar;
  if (!Number.isInteger(bars)) return [];
  const out: WrittenLoop[] = [];
  for (const cycles of [1, 2])
    for (const first of [0, 1])
      if (first + cycles <= repeat) out.push({ start: first * bars, bars: cycles * bars, cycles });
  return out;
}

/**
 * Whether the tonic chord of the clip's reference key sounds in it: a chord on the key's tonic with
 * the key's third and fifth (sevenths count). The key is the one covering most of the clip, as
 * major or minor. A loop without it cannot show its key from the chords alone.
 */
export function tonicHeard(truth: GroundTruth): boolean {
  const key = truth.keys.reduce<GroundTruth['keys'][number] | undefined>(
    (best, k) => (!best || k.end - k.start > best.end - best.start ? k : best),
    undefined,
  );
  if (!key) return false;
  const third = majorOrMinor(key.mode) === 'major' ? 4 : 3;
  return truth.chords.some((c) => {
    const intervals: readonly number[] = CHORD_INTERVALS[c.quality];
    return c.root === key.tonic && intervals.includes(third) && intervals.includes(7);
  });
}
