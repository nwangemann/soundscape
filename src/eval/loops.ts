import type { Audio } from '../core/analysis.ts';
import type { GroundTruth } from '../testset/score.ts';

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
