import { describe, expect, it } from 'vitest';
import { chordLabel } from './chord';
import { parseKey } from './mode';
import { parseRoman } from './roman';

const label = (numeral: string, key: string) => chordLabel(parseRoman(numeral, parseKey(key)));

describe('parseRoman', () => {
  it('reads diatonic triads in major', () => {
    expect(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'].map((n) => label(n, 'C major'))).toEqual([
      'C:maj',
      'D:min',
      'E:min',
      'F:maj',
      'G:maj',
      'A:min',
      'B:dim',
    ]);
  });

  it('counts degrees in the key’s own scale', () => {
    expect(label('VI', 'A minor')).toBe('F:maj');
    expect(label('VII', 'A minor')).toBe('G:maj');
    expect(label('VII', 'G mixolydian')).toBe('F:maj');
    expect(label('II', 'E phrygian')).toBe('F:maj');
    expect(label('IV', 'D dorian')).toBe('G:maj');
  });

  it('takes case for the triad, so a major V in minor needs no accidental', () => {
    expect(label('V', 'A minor')).toBe('E:maj');
    expect(label('V7', 'G minor')).toBe('D:7');
    expect(label('iv', 'E major')).toBe('A:min');
  });

  it('raises the leading tone for diminished vii in minor only', () => {
    expect(label('vii°7', 'G minor')).toBe('F#:dim7');
    expect(label('viiø7', 'A minor')).toBe('G#:hdim7');
    expect(label('vii°', 'C major')).toBe('B:dim');
    expect(label('vii', 'E phrygian')).toBe('D:min');
  });

  it('applies accidentals', () => {
    expect(label('bVII', 'E major')).toBe('D:maj');
    expect(label('bIII', 'C major')).toBe('D#:maj');
    expect(label('#iv°', 'C major')).toBe('F#:dim');
  });

  it('reads sevenths, suspensions and augmented triads', () => {
    expect(label('Imaj7', 'F major')).toBe('F:maj7');
    expect(label('ii7', 'C major')).toBe('D:min7');
    expect(label('Vsus4', 'D major')).toBe('A:sus4');
    expect(label('III+', 'A minor')).toBe('C:aug');
  });

  it('reads secondary chords in the major key of their target', () => {
    expect(label('V7/V', 'C major')).toBe('D:7');
    expect(label('V7/vi', 'C major')).toBe('E:7');
    expect(label('vii°7/V', 'C major')).toBe('F#:dim7');
    expect(label('V/V/V', 'C major')).toBe('A:maj');
  });

  it('rejects malformed numerals', () => {
    for (const bad of ['', 'VIII', 'Iv', 'V°', 'ivmaj7', 'X', 'I/']) {
      expect(() => parseRoman(bad, parseKey('C major')), bad).toThrow(RangeError);
    }
  });
});
