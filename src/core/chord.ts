import { pitchClass, pitchClassName } from './pitch.ts';

/**
 * Chord qualities as semitone intervals above the root. The names are Harte shorthands,
 * the syntax MIREX chord evaluation uses, so labels such as "G:7" compare directly.
 */
export const CHORD_INTERVALS = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dim7: [0, 3, 6, 9],
  hdim7: [0, 3, 6, 10],
} as const satisfies Record<string, readonly number[]>;

export type ChordQuality = keyof typeof CHORD_INTERVALS;

/** A chord in root position: root pitch class and quality. */
export interface Chord {
  readonly root: number;
  readonly quality: ChordQuality;
}

/** Harte label such as "C:maj", "A:min" or "D:7" (roots spelled with sharps). */
export function chordLabel(chord: Chord): string {
  return `${pitchClassName(chord.root)}:${chord.quality}`;
}

/** Whether two chords are the same root and quality; two "no chord"s (null) are the same too. */
export function sameChord(a: Chord | null, b: Chord | null): boolean {
  return a === null || b === null ? a === b : a.root === b.root && a.quality === b.quality;
}

/** Pitch classes of a chord, root first. */
export function chordPitchClasses(chord: Chord): number[] {
  return CHORD_INTERVALS[chord.quality].map((interval) => pitchClass(chord.root + interval));
}
