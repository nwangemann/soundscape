import { describe, expect, it } from 'vitest';
import { chordLabel, chordPitchClasses } from './chord';

describe('chordLabel', () => {
  it('writes Harte labels', () => {
    expect(chordLabel({ root: 0, quality: 'maj' })).toBe('C:maj');
    expect(chordLabel({ root: 9, quality: 'min' })).toBe('A:min');
    expect(chordLabel({ root: 2, quality: '7' })).toBe('D:7');
    expect(chordLabel({ root: 6, quality: 'hdim7' })).toBe('F#:hdim7');
  });
});

describe('chordPitchClasses', () => {
  it('stacks intervals on the root and wraps the octave', () => {
    expect(chordPitchClasses({ root: 0, quality: 'maj' })).toEqual([0, 4, 7]);
    expect(chordPitchClasses({ root: 7, quality: '7' })).toEqual([7, 11, 2, 5]);
    expect(chordPitchClasses({ root: 11, quality: 'dim7' })).toEqual([11, 2, 5, 8]);
  });
});
