import { describe, expect, it } from 'vitest';
import {
  frequencyToMidi,
  frequencyToPitchClass,
  midiToFrequency,
  parsePitchClass,
  pitchClass,
  pitchClassName,
} from './pitch';

describe('midiToFrequency', () => {
  it('puts A4 at 440 Hz and doubles per octave', () => {
    expect(midiToFrequency(69)).toBe(440);
    expect(midiToFrequency(81)).toBe(880);
    expect(midiToFrequency(57)).toBe(220);
  });

  it('gives middle C at about 261.63 Hz', () => {
    expect(midiToFrequency(60)).toBeCloseTo(261.626, 3);
  });

  it('honours another tuning reference', () => {
    expect(midiToFrequency(69, 432)).toBe(432);
  });
});

describe('frequencyToMidi', () => {
  it('inverts midiToFrequency', () => {
    for (const midi of [21, 48, 60, 69.5, 108]) {
      expect(frequencyToMidi(midiToFrequency(midi))).toBeCloseTo(midi, 10);
    }
  });

  it('rejects non-positive frequencies', () => {
    expect(() => frequencyToMidi(0)).toThrow(RangeError);
    expect(() => frequencyToMidi(-1)).toThrow(RangeError);
    expect(() => frequencyToMidi(Number.NaN)).toThrow(RangeError);
  });
});

describe('pitchClass', () => {
  it('wraps octaves and negative notes into 0–11', () => {
    expect(pitchClass(60)).toBe(0);
    expect(pitchClass(71)).toBe(11);
    expect(pitchClass(-1)).toBe(11);
    expect(pitchClass(-12)).toBe(0);
  });

  it('rounds to the nearest semitone', () => {
    expect(pitchClass(60.4)).toBe(0);
    expect(pitchClass(60.6)).toBe(1);
  });
});

describe('frequencyToPitchClass', () => {
  it('bins slightly detuned notes into the right pitch class', () => {
    expect(frequencyToPitchClass(440)).toBe(9);
    expect(frequencyToPitchClass(445)).toBe(9);
    expect(frequencyToPitchClass(261.6)).toBe(0);
    expect(frequencyToPitchClass(30.87)).toBe(11);
  });
});

describe('pitchClassName', () => {
  it('names pitch classes with sharps', () => {
    expect(pitchClassName(0)).toBe('C');
    expect(pitchClassName(1)).toBe('C#');
    expect(pitchClassName(13)).toBe('C#');
    expect(pitchClassName(-1)).toBe('B');
  });
});

describe('parsePitchClass', () => {
  it('reads letters, sharps and flats', () => {
    expect(parsePitchClass('C')).toBe(0);
    expect(parsePitchClass('F#')).toBe(6);
    expect(parsePitchClass('Bb')).toBe(10);
    expect(parsePitchClass('E♭')).toBe(3);
    expect(parsePitchClass('Cb')).toBe(11);
    expect(parsePitchClass('B#')).toBe(0);
    expect(parsePitchClass('g')).toBe(7);
  });

  it('rejects other text', () => {
    expect(() => parsePitchClass('H')).toThrow(RangeError);
    expect(() => parsePitchClass('C major')).toThrow(RangeError);
    expect(() => parsePitchClass('')).toThrow(RangeError);
  });
});
