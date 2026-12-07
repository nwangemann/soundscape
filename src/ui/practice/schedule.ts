/**
 * The arithmetic of the practice scheduler (ADR 0025): mapping the recording's clock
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

/** A note to play: media times, MIDI pitch, velocity 0–1. */
export interface ScheduledNote {
  readonly start: number;
  readonly end: number;
  readonly pitch: number;
  readonly velocity: number;
}

export interface NoteWindow {
  /** In order of start. */
  readonly notes: readonly ScheduledNote[];
  readonly loop?: Loop | undefined;
  /** Media time, inclusive. */
  readonly from: number;
  /** Media time, exclusive. */
  readonly to: number;
}

/**
 * The notes that start between `from` and `to`. With a loop, nothing starting at or past its end,
 * and a note held over the end is cut there (the wrap re-syncs and strikes again).
 */
export function notesDue({ notes, loop, from, to }: NoteWindow): ScheduledNote[] {
  const end = loop ? Math.min(to, loop.end) : to;
  const starts = notes.map((note) => note.start);
  return notes
    .slice(lowerBound(starts, from), lowerBound(starts, end))
    .map((note) => (loop && note.end > loop.end ? { ...note, end: loop.end } : note));
}

/** Gains of the song and the chord backing. */
export interface MixGains {
  readonly song: number;
  readonly chords: number;
}

/**
 * The song and chord gains for a "Song ↔ Chords" balance of 0–100: both full at 50, the chords
 * alone at 100, the song alone at 0. With the backing off the song plays at full gain whatever the
 * balance.
 */
export function mixGains(balance: number, chordsOn: boolean): MixGains {
  if (!chordsOn) return { song: 1, chords: 0 };
  const b = Math.min(100, Math.max(0, balance)) / 100;
  return { song: Math.min(1, 2 * (1 - b)), chords: Math.min(1, 2 * b) };
}

/** How far ahead the scheduler queues sounds, in seconds of context time, while the page shows. */
export const LOOKAHEAD_SECONDS = 0.2;
/**
 * The lookahead while the page is hidden. Browsers run a hidden page's timers about once a
 * second, so a scheduler on the timer fallback still has the next beats queued at each tick. The
 * cost: a seek while hidden can leave up to this much stale sound, which the seek event clears.
 */
export const HIDDEN_LOOKAHEAD_SECONDS = 1.5;

/** The scheduler's lookahead for a page that is or is not hidden. */
export const lookahead = (hidden: boolean) =>
  hidden ? HIDDEN_LOOKAHEAD_SECONDS : LOOKAHEAD_SECONDS;

/** Audio frames between scheduler ticks: `seconds` at `sampleRate`, at least one render quantum. */
export const tickFrames = (sampleRate: number, seconds: number) =>
  Math.max(128, Math.round(sampleRate * seconds));
