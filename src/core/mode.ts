import { parsePitchClass, pitchClassName } from './pitch.ts';

/** The seven diatonic modes; "major" is Ionian and "minor" is natural minor (Aeolian). */
export const MODES = [
  'major',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'minor',
  'locrian',
] as const;

export type Mode = (typeof MODES)[number];

/** A key: tonic pitch class (C = 0) and mode. */
export interface Key {
  readonly tonic: number;
  readonly mode: Mode;
}

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11] as const;

const MODE_ALIASES: Readonly<Record<string, Mode>> = {
  ionian: 'major',
  aeolian: 'minor',
};

/** Semitone offsets of a mode's seven degrees from its tonic, e.g. dorian → 0 2 3 5 7 9 10. */
export function modeScale(mode: Mode): readonly number[] {
  const rotation = MODES.indexOf(mode);
  const start = MAJOR_SCALE[rotation] ?? 0;
  return MAJOR_SCALE.map((_, i) => ((MAJOR_SCALE[(i + rotation) % 7] ?? 0) - start + 12) % 12);
}

/**
 * The tonic of the major key with the same notes as `key`: C for D dorian and for A minor. It
 * says how the key's notes are spelled (Bb, not A#, in C mixolydian, whose notes are F major's).
 */
export function relativeMajor(key: Key): number {
  return (((key.tonic - (MAJOR_SCALE[MODES.indexOf(key.mode)] ?? 0)) % 12) + 12) % 12;
}

/** Five-note scales: a mode with two of its degrees left out. */
export const PENTATONICS = ['major pentatonic', 'minor pentatonic'] as const;

export type Pentatonic = (typeof PENTATONICS)[number];

/** A scale to play in: one of the seven modes or a pentatonic. Keys are still modes only. */
export type Scale = Mode | Pentatonic;

export const SCALES: readonly Scale[] = [...MODES, ...PENTATONICS];

/** The mode a pentatonic takes its notes from, and the degrees (from 0) it keeps. */
const PENTATONIC_OF: Readonly<Record<Pentatonic, { mode: Mode; degrees: readonly number[] }>> = {
  // Without the fourth and the seventh, the two notes a semitone from a neighbour.
  'major pentatonic': { mode: 'major', degrees: [0, 1, 2, 4, 5] },
  // The same five notes from the relative minor: without its second and sixth.
  'minor pentatonic': { mode: 'minor', degrees: [0, 2, 3, 4, 6] },
};

const isPentatonic = (scale: Scale): scale is Pentatonic =>
  PENTATONICS.some((name) => name === scale);

/** The mode a scale's notes come from: itself for a mode, major or minor for a pentatonic. */
export function scaleMode(scale: Scale): Mode {
  return isPentatonic(scale) ? PENTATONIC_OF[scale].mode : scale;
}

/** Semitone offsets of a scale's degrees from its tonic, e.g. minor pentatonic → 0 3 5 7 10. */
export function scaleSteps(scale: Scale): readonly number[] {
  if (!isPentatonic(scale)) return modeScale(scale);
  const { mode, degrees } = PENTATONIC_OF[scale];
  const steps = modeScale(mode);
  return degrees.map((degree) => steps[degree] ?? 0);
}

/** Parse "G major", "D dorian", "Bb minor" or "A aeolian" (case-insensitive mode). */
export function parseKey(text: string): Key {
  const [tonicName, modeName, ...rest] = text.trim().split(/\s+/);
  if (tonicName === undefined || modeName === undefined || rest.length > 0) {
    throw new RangeError(`Not a key: "${text}"`);
  }
  const lower = modeName.toLowerCase();
  const mode = MODE_ALIASES[lower] ?? MODES.find((m) => m === lower);
  if (mode === undefined) throw new RangeError(`Unknown mode "${modeName}" in "${text}"`);
  return { tonic: parsePitchClass(tonicName), mode };
}

/** Name a key with sharps, e.g. "F# major". */
export function keyName(key: Key): string {
  return `${pitchClassName(key.tonic)} ${key.mode}`;
}
