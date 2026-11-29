/** Pitch-class names, sharps only; index is the pitch class (C = 0). */
export const PITCH_CLASS_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export type PitchClassName = (typeof PITCH_CLASS_NAMES)[number];

/** Concert pitch: A4 (MIDI 69) in hertz. */
export const A4_HZ = 440;
const A4_MIDI = 69;

/** Equal-tempered frequency of a MIDI note number (fractional notes allowed). */
export function midiToFrequency(midi: number, a4 = A4_HZ): number {
  return a4 * 2 ** ((midi - A4_MIDI) / 12);
}

/** Fractional MIDI note number of a frequency; 69 is A4. */
export function frequencyToMidi(hz: number, a4 = A4_HZ): number {
  if (!(hz > 0)) throw new RangeError(`Frequency must be positive, got ${hz}`);
  return A4_MIDI + 12 * Math.log2(hz / a4);
}

/** Pitch class 0–11 of a MIDI note, rounding to the nearest semitone; works for negative notes. */
export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

/** Nearest pitch class of a frequency, the bin a chroma vector sorts energy into. */
export function frequencyToPitchClass(hz: number, a4 = A4_HZ): number {
  return pitchClass(frequencyToMidi(hz, a4));
}

/** Name of a pitch class (any integer, wrapped into 0–11). */
export function pitchClassName(pc: number): PitchClassName {
  const name = PITCH_CLASS_NAMES[pitchClass(pc)];
  if (name === undefined) throw new RangeError(`Not a pitch class: ${pc}`);
  return name;
}

const LETTER_PITCH_CLASS: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Pitch class of a note name such as "C", "F#", "Bb" or "E♭♭"; any number of sharps or flats. */
export function parsePitchClass(name: string): number {
  const match = /^([A-Ga-g])([#♯b♭]*)$/.exec(name.trim());
  const letter = match?.[1];
  if (match === null || letter === undefined) throw new RangeError(`Not a note name: "${name}"`);
  let pc = LETTER_PITCH_CLASS[letter.toUpperCase()] ?? 0;
  for (const sign of match[2] ?? '') pc += sign === '#' || sign === '♯' ? 1 : -1;
  return pitchClass(pc);
}
