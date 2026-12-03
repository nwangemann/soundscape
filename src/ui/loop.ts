/**
 * Practice loops: a stretch of the recording that plays over and over. Loops are snapped to the
 * bar lines where the downbeats are close, so a loop of a section or of a few chords repeats whole
 * bars. The player (`player.ts`) wraps playback with `wrap` and keeps or drops a loop on a seek
 * with `keepsLoop`. Pure TypeScript, unit-tested.
 */
import type { ChordBlock, SectionBand } from './timeline.ts';

/** A stretch of the recording to repeat, in seconds, with a name for the practice bar ("A 2"). */
export interface Loop {
  readonly start: number;
  readonly end: number;
  readonly label: string;
}

/** Seconds before the loop's end at which playback wraps: a frame early beats a frame late. */
export const WRAP_LEAD = 0.01;
/** Seconds before the start a seek may land and still count as inside (the browser rounds down). */
const START_SLACK = 0.05;
/** Shortest loop without bars, in seconds. */
const MIN_SECONDS = 1;

function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** The median bar length, from at least two downbeats. */
function barLength(downbeats: readonly number[]): number | undefined {
  const gaps = downbeats.slice(1).map((time, index) => time - (downbeats[index] ?? 0));
  const bar = median(gaps.filter((gap) => gap > 0));
  return bar !== undefined && bar > 0 ? bar : undefined;
}

/** The downbeat nearest `time` when within half a bar, else `time`. */
function snapTime(time: number, downbeats: readonly number[], bar: number): number {
  let nearest: number | undefined;
  for (const downbeat of downbeats) {
    if (nearest === undefined || Math.abs(downbeat - time) < Math.abs(nearest - time)) {
      nearest = downbeat;
    }
  }
  return nearest !== undefined && Math.abs(nearest - time) <= bar / 2 ? nearest : time;
}

/**
 * Snap a loop's bounds to the bar lines: each bound moves to the nearest downbeat within half a
 * (median) bar, or stays where it is. The loop lasts at least one bar, or one second without bars.
 * The bounds may come in either order.
 */
export function snapLoop(
  start: number,
  end: number,
  downbeats: readonly number[] | undefined,
): { start: number; end: number } {
  const from = Math.min(start, end);
  const to = Math.max(start, end);
  const bar = downbeats ? barLength(downbeats) : undefined;
  if (!downbeats || bar === undefined) {
    return { start: from, end: Math.max(to, from + MIN_SECONDS) };
  }
  const snappedStart = snapTime(from, downbeats, bar);
  const snappedEnd = snapTime(to, downbeats, bar);
  if (snappedEnd - snappedStart >= bar * 0.75) return { start: snappedStart, end: snappedEnd };
  // Too short: the bar the loop starts in (a beat's slack, as a chord may start just early),
  // through the next bar line.
  const barStart = downbeats.findLast((downbeat) => downbeat <= from + bar / 4);
  const first = barStart !== undefined && from - barStart < bar ? barStart : from;
  const next = downbeats.find((downbeat) => downbeat >= first + bar * 0.5);
  return {
    start: first,
    end: next !== undefined && next - first <= bar * 1.5 ? next : first + bar,
  };
}

/** The section's name for the practice bar: "A", or "A (2)" for its second time. */
export function sectionName(band: Pick<SectionBand, 'label' | 'occurrence'>): string {
  return band.occurrence > 1 ? `${band.label} (${band.occurrence})` : band.label;
}

/** A loop over one section of the form, snapped to the bars. */
export function loopOfSection(
  band: Pick<SectionBand, 'start' | 'end' | 'label' | 'occurrence'>,
  downbeats: readonly number[] | undefined,
): Loop {
  return { ...snapLoop(band.start, band.end, downbeats), label: sectionName(band) };
}

/**
 * A loop from chord `from` through chord `to` (in either order), snapped to the bars. Named by
 * its first and last chords ("G to Em"), or one name for a single chord.
 */
export function loopOfChords(
  blocks: readonly Pick<ChordBlock, 'start' | 'end' | 'name'>[],
  from: number,
  to: number,
  downbeats: readonly number[] | undefined,
): Loop | undefined {
  const first = blocks[Math.min(from, to)];
  const last = blocks[Math.max(from, to)];
  if (!first || !last) return undefined;
  const label = first === last ? first.name : `${first.name} to ${last.name}`;
  return { ...snapLoop(first.start, last.end, downbeats), label };
}

/** Where to seek when playback at `time` has reached the loop's end, or undefined to play on. */
export function wrap(time: number, loop: Loop | undefined): number | undefined {
  return loop && time >= loop.end - WRAP_LEAD ? loop.start : undefined;
}

/** Whether a seek to `target` stays inside the loop, so the loop is kept. */
export function keepsLoop(target: number, loop: Loop): boolean {
  return target >= loop.start - START_SLACK && target <= loop.end;
}
