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
