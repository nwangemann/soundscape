import type { Chord, ChordQuality } from './chord.ts';
import { romanNumeral, type KeyOf } from './harmony.ts';
import { pitchClass } from './pitch.ts';

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** Lead-sheet suffixes: "C", "Cm", "C7", "Cmaj7", "Cm7", "C°", "C°7", "Cø7", "C+", "Csus4". */
const SUFFIX: Readonly<Record<ChordQuality, string>> = {
  maj: '',
  min: 'm',
  dim: '°',
  aug: '+',
  sus2: 'sus2',
  sus4: 'sus4',
  '7': '7',
  maj7: 'maj7',
  min7: 'm7',
  dim7: '°7',
  hdim7: 'ø7',
};

// Keys written with flats: F, Bb, Eb, Ab, Db, Gb major and their relative minors.
const FLAT_MAJOR_TONICS = new Set([5, 10, 3, 8, 1, 6]);

/** Whether a key is written with flats, so its chords are too (Bb, not A#, in F major). */
export function usesFlats(key: KeyOf | undefined): boolean {
  if (!key) return false;
  const relativeMajor = key.tonality === 'major' ? key.tonic : (key.tonic + 3) % 12;
  return FLAT_MAJOR_TONICS.has(relativeMajor);
}

/** A pitch class as a note name, with sharps or flats: "F#" or "Gb". */
export function noteName(pc: number, flats = false): string {
  return (flats ? FLATS : SHARPS)[pitchClass(pc)] ?? 'C';
}

/** A chord as a lead sheet writes it, e.g. "Am", "D7", "Bbmaj7"; "N.C." for no chord. */
export function chordName(chord: Chord | null, flats = false): string {
  if (!chord) return 'N.C.';
  return `${noteName(chord.root, flats)}${SUFFIX[chord.quality]}`;
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const NATURALS = [0, 2, 4, 5, 7, 9, 11] as const;

/**
 * Spell pitch class `pc` as the note `steps` letters above `from` (a note name such as "Eb"), so
 * the letter follows the scale: three letters above C, pitch class 8 is "Ab", not "G#".
 */
export function spellAbove(from: string, steps: number, pc: number): string {
  const letter = (Math.max(LETTERS.indexOf(from[0] as (typeof LETTERS)[number]), 0) + steps) % 7;
  let offset = pitchClass(pc - (NATURALS[letter] ?? 0));
  if (offset > 6) offset -= 12;
  return (LETTERS[letter] ?? 'C') + (offset > 0 ? '#'.repeat(offset) : 'b'.repeat(-offset));
}

/** The note on scale degree `degree` (0 = tonic) of a key, at pitch class `pc`: "Ab" for ♭6 in C. */
export function degreeName(key: KeyOf, degree: number, pc: number): string {
  return spellAbove(noteName(key.tonic, usesFlats(key)), degree, pc);
}

/**
 * Whether a chord's root is written with flats: as its numeral's accidental says (♭VI in C is Ab,
 * ♯IV is F#), or else as its key is written.
 */
export function numeralFlats(numeral: string | undefined, key: KeyOf | undefined): boolean {
  if (numeral?.startsWith('b')) return true;
  if (numeral?.startsWith('#')) return false;
  return usesFlats(key);
}

/**
 * Whether a chord on `root` is written with flats in `key`, from the root alone: as the accidental
 * of its numeral there says (Eb, Ab and Bb in C major, as bIII, bVI and bVII; F# as #IV; C# and G#
 * in A minor), or else as the key is written. For naming a root before its quality is known, as the
 * chord editor does, so a root reads the same whatever the quality.
 */
export function rootFlats(root: number, key: KeyOf | undefined): boolean {
  return numeralFlats(key && romanNumeral({ root, quality: 'maj' }, key)?.numeral, key);
}
