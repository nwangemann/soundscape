import { describe, expect, it } from 'vitest';
import { degreeName, noteName, numeralFlats, spellAbove } from './spelling';

const C_MAJOR = { tonic: 0, tonality: 'major' } as const;
const F_MAJOR = { tonic: 5, tonality: 'major' } as const;

describe('spelling', () => {
  it('names pitch classes with sharps or flats', () => {
    expect(noteName(8)).toBe('G#');
    expect(noteName(8, true)).toBe('Ab');
    expect(noteName(-1)).toBe('B');
  });

  it('spells notes by scale degree', () => {
    expect(degreeName(C_MAJOR, 5, 8)).toBe('Ab'); // b6 of C
    expect(degreeName(C_MAJOR, 3, 6)).toBe('F#'); // #4 of C
    expect(degreeName(F_MAJOR, 3, 10)).toBe('Bb'); // 4 of F
    expect(degreeName({ tonic: 9, tonality: 'minor' }, 6, 8)).toBe('G#'); // leading tone of A minor
    expect(spellAbove('E', 2, 8)).toBe('G#');
    expect(spellAbove('Db', 1, 3)).toBe('Eb');
  });

  it("follows a numeral's accidental, else the key", () => {
    expect(numeralFlats('bVI', C_MAJOR)).toBe(true);
    expect(numeralFlats('#IV', F_MAJOR)).toBe(false);
    expect(numeralFlats('IV', F_MAJOR)).toBe(true);
    expect(numeralFlats(undefined, C_MAJOR)).toBe(false);
  });
});
