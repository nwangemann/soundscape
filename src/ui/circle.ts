// Layout of the circle of fifths: where each chord sits, which chords the key at a moment holds,
// and the path the music took through the circle. Pure, so it is unit-tested in Node.
import type { Analysis, ChordEstimate } from '@/core/analysis.ts';
import { CHORD_INTERVALS, type Chord } from '@/core/chord.ts';
import { keyLabel } from '@/core/explain.ts';
import { MODES, type Mode } from '@/core/mode.ts';
import { chordName, noteName } from '@/core/spelling.ts';
import { blockIndexAt, flatsAt, formatClock } from './timeline.ts';

/** Major chords sit on the outer ring, minor ones on the inner ring, under their relative major. */
export type Ring = 'outer' | 'inner';

/** Radii of the two rings in a unit square centred on (0.5, 0.5). */
export const RING_RADIUS: Readonly<Record<Ring, number>> = { outer: 0.42, inner: 0.27 };

/** The number of chord changes the path keeps. */
export const PATH_LENGTH = 8;

/** One of the 24 places on the circle. */
export interface CircleSlot {
  /** Root pitch class (C = 0). */
  readonly root: number;
  readonly ring: Ring;
  /** "C", "Am", "Bb": spelled with the flats or sharps of the key at the layout's time. */
  readonly name: string;
  /** True when the chord belongs to the key at the layout's time. */
  readonly diatonic: boolean;
  /** True when the music plays this chord somewhere. */
  readonly used: boolean;
  /** The first time the chord starts, when it is used. */
  readonly firstStart?: number;
  /** Every time the chord starts after another chord or a rest, in time order. */
  readonly starts: readonly number[];
}

/** One move between two chords; `from` and `to` are slot indices, `age` 0 for the newest move. */
export interface PathStep {
  readonly from: number;
  readonly to: number;
  readonly age: number;
}

export interface CircleLayout {
  /** All 24 slots: the 12 outer ones in circle order from the top, then the 12 inner ones. */
  readonly slots: readonly CircleSlot[];
  /** Index of the slot sounding at the layout's time; absent during a rest or outside the chords. */
  readonly current?: number;
  /** The last moves up to the layout's time, oldest first; repeats of a slot are joined. */
  readonly path: readonly PathStep[];
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Position on the circle, 0 at the top and clockwise, of a major root pitch class. */
const fifthsIndex = (pc: number) => mod12(7 * pc);

/** The circle index where `root` sits on `ring`: a minor root sits under its relative major. */
export function circleIndex(root: number, ring: Ring): number {
  return fifthsIndex(ring === 'outer' ? root : root + 3);
}

/** The root pitch class at circle index `index` on `ring` (7 is its own inverse mod 12). */
function rootAt(index: number, ring: Ring): number {
  const major = mod12(7 * index);
  return ring === 'outer' ? major : mod12(major - 3);
}

/** Where a chord root sits on a ring, in a unit square with y pointing down. */
export function position(root: number, ring: Ring): { x: number; y: number } {
  const angle = (circleIndex(root, ring) * Math.PI) / 6;
  const radius = RING_RADIUS[ring];
  return { x: 0.5 + radius * Math.sin(angle), y: 0.5 - radius * Math.cos(angle) };
}

/** The ring a chord belongs on: chords with a minor third are inner, the rest outer. */
export function ringOf(chord: Chord): Ring {
  return (CHORD_INTERVALS[chord.quality] as readonly number[]).includes(3) ? 'inner' : 'outer';
}

/** The index in `slots` of a chord, or undefined for no chord. */
export function slotIndexOf(chord: Chord | null): number | undefined {
  if (!chord) return undefined;
  const ring = ringOf(chord);
  return circleIndex(chord.root, ring) + (ring === 'inner' ? 12 : 0);
}

/** How far above its parent major tonic each mode starts. */
const MODE_DEGREE: Readonly<Record<Mode, number>> = Object.fromEntries(
  MODES.map((mode, i) => [mode, [0, 2, 4, 5, 7, 9, 11][i] ?? 0]),
) as Record<Mode, number>;

/** The key segment at `time`, or the last one after the keys end. */
function keyAt(analysis: Analysis, time: number) {
  const keys = analysis.keys;
  return keys?.find((k) => k.start <= time && time < k.end) ?? keys?.at(-1);
}

/** The circle index of the key at `time`: its parent major's place on the outer ring. */
function keyIndexAt(analysis: Analysis, time: number): number | undefined {
  const key = keyAt(analysis, time);
  return key && fifthsIndex(key.tonic - MODE_DEGREE[key.mode]);
}

/** The chords with a place on the circle, joined where a slot repeats without a rest between. */
function occurrences(chords: readonly ChordEstimate[]) {
  const result: { slot: number; start: number }[] = [];
  let previous: number | undefined;
  for (const c of chords) {
    const slot = slotIndexOf(c.chord);
    if (slot !== undefined && slot !== previous) result.push({ slot, start: c.start });
    previous = slot;
  }
  return result;
}

/** The circle of fifths for `analysis` as it stands at `time` (seconds). */
export function circleLayout(analysis: Analysis, time: number): CircleLayout {
  const chords = analysis.chords ?? [];
  const flats = flatsAt(analysis.keys, time);
  const keyIndex = keyIndexAt(analysis, time);
  const runs = occurrences(chords);

  const starts: number[][] = Array.from({ length: 24 }, () => []);
  for (const run of runs) starts[run.slot]?.push(run.start);

  const slots = (['outer', 'inner'] as const).flatMap((ring) =>
    Array.from({ length: 12 }, (_, index): CircleSlot => {
      const root = rootAt(index, ring);
      const slotStarts = starts[index + (ring === 'inner' ? 12 : 0)] ?? [];
      const distance = keyIndex === undefined ? undefined : mod12(index - keyIndex);
      return {
        root,
        ring,
        name: chordName({ root, quality: ring === 'outer' ? 'maj' : 'min' }, flats),
        diatonic: distance !== undefined && (distance <= 1 || distance === 11),
        used: slotStarts.length > 0,
        ...(slotStarts.length > 0 && { firstStart: slotStarts[0] }),
        starts: slotStarts,
      };
    }),
  );

  const sounding = chords[blockIndexAt(chords, time)];
  const current = sounding && slotIndexOf(sounding.chord);

  // The path ignores rests: a slot heard on both sides of a rest is one stop.
  const stops: number[] = [];
  for (const run of runs) {
    if (run.start > time) break;
    if (stops.at(-1) !== run.slot) stops.push(run.slot);
  }
  const moves = stops.slice(-(PATH_LENGTH + 1));
  const path = moves.slice(1).map((to, i) => ({
    from: moves[i] ?? to,
    to,
    age: moves.length - 2 - i,
  }));

  return { slots, ...(current !== undefined && { current }), path };
}

/** The time to seek to for `slot`: its first start after `time`, else its first start (wraps). */
export function nextStart(slot: CircleSlot, time: number): number | undefined {
  return slot.starts.find((start) => start > time) ?? slot.starts[0];
}

/**
 * Which moment of the chords `time` falls in, as one number, so a view can re-render only when it
 * changes: the index of the chord sounding, or -1 - n when no chord sounds and n chords have
 * started (before the first, in a gap, after the last).
 */
export function circleMoment(chords: readonly ChordEstimate[], time: number): number {
  const index = blockIndexAt(chords, time);
  if (index >= 0) return index;
  return -1 - chords.filter((c) => c.start <= time).length;
}

/** A time inside `moment` (see `circleMoment`), to lay the circle out at. */
export function momentTime(chords: readonly ChordEstimate[], moment: number): number {
  if (moment >= 0) return chords[moment]?.start ?? 0;
  const started = -1 - moment;
  return started === 0 ? 0 : (chords[started - 1]?.end ?? 0);
}

/** A slot's full name, as a button reads it: "G major, 6 times, next at 0:42". */
export function slotLabel(slot: CircleSlot, time: number, flats: boolean): string {
  const name = `${noteName(slot.root, flats)} ${slot.ring === 'outer' ? 'major' : 'minor'}`;
  if (!slot.used) return name;
  const count = slot.starts.length;
  const times = count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`;
  const next = nextStart(slot, time);
  return `${name}, ${times}${next === undefined ? '' : `, next at ${formatClock(next)}`}`;
}

/** The sentence under the circle: the key at `time` and what the shading and lines mean. */
export function circleCaption(analysis: Analysis, time: number): string {
  const key = keyAt(analysis, time);
  const lines = 'Lines trace the last chord changes, fading with age.';
  if (!key) return `Chords played are buttons that jump to their next time. ${lines}`;
  return `In ${keyLabel(key.tonic, key.mode)}: its six main chords are shaded. Chords played are buttons that jump to their next time. ${lines}`;
}
