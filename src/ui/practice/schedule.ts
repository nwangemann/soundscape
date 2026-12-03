/**
 * The arithmetic of the practice scheduler (Phase 3 decision D5): mapping the recording's clock
 * (media time, seconds into the file) to the audio context's clock, and picking which beats fall
 * in a scheduling window. Pure TypeScript, unit-tested; `engine.ts` does the Web Audio part.
 */
import type { Loop } from '../loop.ts';

/** One reading of both clocks at the same moment, and the playback rate since then. */
export interface ClockSync {
  /** Media time, seconds into the recording. */
  readonly media: number;
  /** `AudioContext.currentTime` at that moment. */
  readonly context: number;
  /** Media seconds per context second. */
  readonly rate: number;
}

/** The context time at which media time `mediaTime` plays, from one reading of both clocks. */
export const contextTime = (sync: ClockSync, mediaTime: number) =>
  sync.context + (mediaTime - sync.media) / sync.rate;

/** The media time playing at context time `time`. */
export const mediaTime = (sync: ClockSync, time: number) =>
  sync.media + (time - sync.context) * sync.rate;

/** The first index in sorted `times` whose value is at or after `value`. */
function lowerBound(times: readonly number[], value: number): number {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((times[middle] ?? 0) < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The times in sorted `times` from `from` (inclusive) to `to` (exclusive). */
export const due = (times: readonly number[], from: number, to: number) =>
  times.slice(lowerBound(times, from), lowerBound(times, to));

export interface Click {
  /** Media time. */
  readonly time: number;
  /** A downbeat: played higher. */
  readonly accent: boolean;
}

export interface ClickWindow {
  readonly beats: readonly number[];
  readonly downbeats?: readonly number[] | undefined;
  readonly loop?: Loop | undefined;
  /** Media time, inclusive. */
  readonly from: number;
  /** Media time, exclusive. */
  readonly to: number;
}

/** Seconds within which a beat counts as a downbeat (they are the same numbers, copied). */
const SAME_BEAT = 1e-6;

/**
 * The clicks to play between `from` and `to`, each a beat, accented on downbeats. With a loop,
 * nothing at or past its end: playback wraps there, and the scheduler re-syncs after the wrap
 * instead of scheduling across it.
 */
export function clicksDue({ beats, downbeats = [], loop, from, to }: ClickWindow): Click[] {
  const end = loop ? Math.min(to, loop.end) : to;
  return due(beats, from, end).map((time) => {
    const near = downbeats[lowerBound(downbeats, time - SAME_BEAT)];
    return { time, accent: near !== undefined && Math.abs(near - time) <= SAME_BEAT };
  });
}

/**
 * Seconds by which the song sounds earlier than its `currentTime` says while the browser's
 * pitch-keeping time-stretch runs, in context time, per unit of `1 / rate − 1`: the element's
 * clock lags what it has already played. Measured in Chromium (ADR 0025): about 12 ms at 90%,
 * 25 ms at 75%, 54 ms at 60% and 70 ms at 50%. At normal speed the stretch is bypassed.
 */
export const STRETCH_LAG_SECONDS = 0.07;

/**
 * How much earlier than the clock mapping a click must sound at `rate` to land with the stretched
 * song. Zero at and above normal speed: faster rates were not measured.
 */
export const stretchLag = (rate: number) =>
  rate > 0 && rate < 1 ? STRETCH_LAG_SECONDS * (1 / rate - 1) : 0;
