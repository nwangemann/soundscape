import { describe, expect, it } from 'vitest';
import {
  keyName,
  MODES,
  modeScale,
  parseKey,
  relativeMajor,
  scaleMode,
  SCALES,
  scaleSteps,
} from './mode';

describe('modeScale', () => {
  it('rotates the major scale', () => {
    expect(modeScale('major')).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(modeScale('dorian')).toEqual([0, 2, 3, 5, 7, 9, 10]);
    expect(modeScale('phrygian')).toEqual([0, 1, 3, 5, 7, 8, 10]);
    expect(modeScale('lydian')).toEqual([0, 2, 4, 6, 7, 9, 11]);
    expect(modeScale('mixolydian')).toEqual([0, 2, 4, 5, 7, 9, 10]);
    expect(modeScale('minor')).toEqual([0, 2, 3, 5, 7, 8, 10]);
    expect(modeScale('locrian')).toEqual([0, 1, 3, 5, 6, 8, 10]);
  });
});

describe('parseKey', () => {
  it('reads a tonic and a mode', () => {
    expect(parseKey('G major')).toEqual({ tonic: 7, mode: 'major' });
    expect(parseKey('Bb minor')).toEqual({ tonic: 10, mode: 'minor' });
    expect(parseKey('D Dorian')).toEqual({ tonic: 2, mode: 'dorian' });
    expect(parseKey('A aeolian')).toEqual({ tonic: 9, mode: 'minor' });
    expect(parseKey('E ionian')).toEqual({ tonic: 4, mode: 'major' });
  });

  it('rejects incomplete or unknown keys', () => {
    expect(() => parseKey('G')).toThrow(RangeError);
    expect(() => parseKey('G blues')).toThrow(RangeError);
    expect(() => parseKey('G major extra')).toThrow(RangeError);
  });
});

describe('keyName', () => {
  it('spells the tonic with sharps', () => {
    expect(keyName({ tonic: 6, mode: 'major' })).toBe('F# major');
  });
});

/** The pitch classes of a scale from a tonic, in order. */
const notes = (tonic: number, steps: readonly number[]) =>
  steps.map((step) => (tonic + step) % 12).toSorted((a, b) => a - b);

describe('relativeMajor', () => {
  it('is the major key with the same notes', () => {
    expect(relativeMajor({ tonic: 0, mode: 'major' })).toBe(0);
    expect(relativeMajor({ tonic: 9, mode: 'minor' })).toBe(0);
    expect(relativeMajor({ tonic: 2, mode: 'dorian' })).toBe(0);
    expect(relativeMajor({ tonic: 0, mode: 'mixolydian' })).toBe(5);
    expect(relativeMajor({ tonic: 0, mode: 'lydian' })).toBe(7);
    expect(relativeMajor({ tonic: 11, mode: 'locrian' })).toBe(0);
  });

  it('holds the notes of every mode', () => {
    for (const mode of MODES) {
      const major = relativeMajor({ tonic: 4, mode });
      expect(notes(4, modeScale(mode))).toEqual(notes(major, modeScale('major')));
    }
  });
});

describe('scaleSteps', () => {
  it('gives a mode its own scale', () => {
    for (const mode of MODES) expect(scaleSteps(mode)).toEqual(modeScale(mode));
  });

  it('gives the pentatonics five notes', () => {
    expect(scaleSteps('major pentatonic')).toEqual([0, 2, 4, 7, 9]);
    expect(scaleSteps('minor pentatonic')).toEqual([0, 3, 5, 7, 10]);
  });

  it('draws a pentatonic from its mode', () => {
    expect(scaleMode('major pentatonic')).toBe('major');
    expect(scaleMode('minor pentatonic')).toBe('minor');
    expect(scaleMode('dorian')).toBe('dorian');
    for (const scale of SCALES) {
      const parent = modeScale(scaleMode(scale));
      expect(scaleSteps(scale).every((step) => parent.includes(step))).toBe(true);
    }
  });

  it('makes A minor pentatonic the notes of C major pentatonic', () => {
    expect(notes(9, scaleSteps('minor pentatonic'))).toEqual(
      notes(0, scaleSteps('major pentatonic')),
    );
  });
});
