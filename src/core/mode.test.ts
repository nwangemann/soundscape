import { describe, expect, it } from 'vitest';
import { keyName, modeScale, parseKey } from './mode';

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
