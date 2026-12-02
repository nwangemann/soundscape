import { describe, expect, it } from 'vitest';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import type { ChordEstimate, KeyEstimate } from './analysis';
import type { Chord } from './chord';
import {
  findCadences,
  inLoop,
  labelNumerals,
  phraseFinals,
  romanNumeral,
  type KeyOf,
} from './harmony';
import { parseKey } from './mode';
import { parseRoman } from './roman';

const C_MAJOR: KeyOf = { tonic: 0, tonality: 'major' };
const A_MINOR: KeyOf = { tonic: 9, tonality: 'minor' };
const maj = (root: number): Chord => ({ root, quality: 'maj' });
const min = (root: number): Chord => ({ root, quality: 'min' });

describe('romanNumeral', () => {
  it('names diatonic triads in major and minor', () => {
    expect(
      [maj(0), min(2), min(4), maj(5), maj(7), min(9)].map((c) => romanNumeral(c, C_MAJOR)),
    ).toEqual(
      ['I', 'ii', 'iii', 'IV', 'V', 'vi'].map((numeral) => ({ numeral, function: 'diatonic' })),
    );
    expect(
      [min(9), maj(0), min(2), min(4), maj(4), maj(5), maj(7)].map(
        (c) => romanNumeral(c, A_MINOR)?.numeral,
      ),
    ).toEqual(['i', 'III', 'iv', 'v', 'V', 'VI', 'VII']);
  });

  it('marks borrowed chords from the parallel key', () => {
    expect(romanNumeral(min(5), C_MAJOR)).toEqual({ numeral: 'iv', function: 'borrowed' });
    expect(romanNumeral(maj(10), C_MAJOR)).toEqual({ numeral: 'bVII', function: 'borrowed' });
    expect(romanNumeral(maj(8), C_MAJOR)).toEqual({ numeral: 'bVI', function: 'borrowed' });
    expect(romanNumeral(maj(2), A_MINOR)).toEqual({ numeral: 'IV', function: 'borrowed' });
    expect(romanNumeral(maj(9), A_MINOR)).toEqual({ numeral: 'I', function: 'borrowed' });
  });

  it('names a secondary dominant only when it resolves down a fifth', () => {
    expect(romanNumeral(maj(2), C_MAJOR, maj(7))).toEqual({
      numeral: 'V/V',
      function: 'secondary',
    });
    expect(romanNumeral(maj(4), C_MAJOR, min(9))).toEqual({
      numeral: 'V/vi',
      function: 'secondary',
    });
    expect(romanNumeral(maj(4), C_MAJOR, maj(5))).toEqual({
      numeral: 'III',
      function: 'chromatic',
    });
    // A diatonic chord moving down a fifth stays diatonic: V–I is not "V/I".
    expect(romanNumeral(maj(7), C_MAJOR, maj(0))?.function).toBe('diatonic');
  });

  it('spells chromatic roots so parseRoman reads them back', () => {
    for (const key of [C_MAJOR, A_MINOR]) {
      for (let root = 0; root < 12; root++) {
        for (const chord of [maj(root), min(root)]) {
          const named = romanNumeral(chord, key);
          const parsed = parseRoman(named?.numeral ?? '', {
            tonic: key.tonic,
            mode: key.tonality,
          });
          expect(parsed).toEqual(chord);
        }
      }
    }
  });

  it('gives no numeral to chords outside major and minor', () => {
    expect(romanNumeral({ root: 11, quality: 'dim' }, C_MAJOR)).toBeUndefined();
  });
});

describe('labelNumerals', () => {
  it('names the written numerals of every major and minor piece in the test set', () => {
    for (const piece of PIECES) {
      const truth = expandPiece(piece);
      const named = labelNumerals(
        truth.chords.map((c) => ({ start: c.start, end: c.end, chord: c })),
        truth.keys,
      );
      const expected = truth.chords
        .filter((c) => !/[°ø]/.test(c.numeral) && /major|minor/.test(c.key))
        .map((c) => c.numeral.replace(/maj7|7/g, ''));
      const tonal = named.filter((n) =>
        truth.keys.some(
          (k) =>
            (k.mode === 'major' || k.mode === 'minor') &&
            k.start <= n.start &&
            n.start < k.end &&
            k.tonic === n.key.tonic,
        ),
      );
      expect(
        tonal.map((n) => n.numeral),
        piece.id,
      ).toEqual(expected);
    }
  });

  it('reads each chord in the key holding its midpoint and skips "N"', () => {
    const keys: KeyEstimate[] = [
      { start: 0, end: 4, tonic: 0, mode: 'major' },
      { start: 4, end: 8, tonic: 7, mode: 'major' },
    ];
    const chords: ChordEstimate[] = [
      { start: 0, end: 1, chord: null },
      { start: 1, end: 3, chord: maj(7) },
      { start: 3, end: 5.5, chord: maj(2) },
      { start: 5.5, end: 8, chord: maj(7) },
    ];
    expect(labelNumerals(chords, keys).map((n) => n.numeral)).toEqual(['V', 'V', 'I']);
  });
});

const numeralsOf = (key: string, line: string) => {
  const k = parseKey(key);
  const chords = line.split(' ').map((n, i) => ({
    start: i,
    end: i + 1,
    chord: parseRoman(n, k),
  }));
  return labelNumerals(chords, [{ start: 0, end: chords.length, ...k }]);
};

describe('findCadences', () => {
  it('finds authentic, plagal and deceptive cadences', () => {
    expect(findCadences(numeralsOf('C major', 'I IV I V vi ii V I'))).toEqual([
      { time: 2, type: 'plagal', from: 'IV', to: 'I' },
      { time: 4, type: 'deceptive', from: 'V', to: 'vi' },
      { time: 7, type: 'authentic', from: 'V', to: 'I' },
    ]);
    expect(findCadences(numeralsOf('A minor', 'i iv V VI iv i')).map((c) => c.type)).toEqual([
      'deceptive',
      'plagal',
    ]);
  });

  it('ignores a minor v and pairs split by silence or a key change', () => {
    expect(findCadences(numeralsOf('A minor', 'v i'))).toEqual([]);
    const [v, i] = numeralsOf('C major', 'V I');
    if (!v || !i) throw new Error('expected two numerals');
    expect(findCadences([v, { ...i, start: 1.5, end: 2.5 }])).toEqual([]);
    expect(findCadences([v, { ...i, key: { tonic: 7, tonality: 'major' } }])).toEqual([]);
  });

  it('finds a half cadence where a phrase ends on V', () => {
    // Two four-chord phrases: the first ends on V, the second on I.
    const numerals = numeralsOf('C major', 'I vi IV V IV ii V I');
    expect(findCadences(numerals, [4, 8])).toEqual([
      { time: 3, type: 'half', from: 'IV', to: 'V' },
      { time: 7, type: 'authentic', from: 'V', to: 'I' },
    ]);
    expect(findCadences(numerals).map((c) => c.type)).toEqual(['authentic']);
  });

  it('drops plagal and deceptive motions inside a loop unless they end a phrase', () => {
    const pop = numeralsOf('G major', 'I V vi IV I V vi IV I V vi IV');
    expect(findCadences(pop)).toEqual([]);
    expect(findCadences(numeralsOf('D minor', 'i IV i IV i IV'))).toEqual([]);
    // The loop's last IV–I closes the piece.
    expect(findCadences(numeralsOf('E major', 'I IV iv I I IV iv I')).map((c) => c.time)).toEqual([
      7,
    ]);
    // Not a loop: the hymn's plagal and deceptive motions stay.
    expect(findCadences(numeralsOf('C major', 'I IV I V vi ii V I')).map((c) => c.type)).toEqual([
      'plagal',
      'deceptive',
      'authentic',
    ]);
  });

  it('finds the phrase-final chord near a boundary that misses a little', () => {
    const numerals = numeralsOf('C major', 'I IV V vi');
    expect([...phraseFinals(numerals, [3])]).toEqual([2]);
    expect([...phraseFinals(numerals, [3.3])]).toEqual([2]);
    expect([...phraseFinals(numerals, [2.8])]).toEqual([2]);
    // Far from any chord end: nothing.
    expect([...phraseFinals(numerals, [10])]).toEqual([]);
  });

  it('reads a boundary at a V–I change as the resolution ending the phrase', () => {
    const numerals = numeralsOf('C major', 'I IV V I IV');
    expect([...phraseFinals(numerals, [3])]).toEqual([3]);
    expect(findCadences(numerals, [3, 5]).map((c) => c.type)).toEqual(['authentic']);
    // Phrase ends known exactly keep the half cadence.
    expect(findCadences(numerals, [3, 5], { exact: true }).map((c) => c.type)).toEqual(['half']);
  });

  it('spots loops of two to four chords, forward or back', () => {
    const loop = numeralsOf('G major', 'I V vi IV I V vi IV');
    expect(inLoop(loop, 2)).toBe(true);
    expect(inLoop(loop, 6)).toBe(true);
    expect(inLoop(numeralsOf('C major', 'I IV I V vi ii V I'), 1)).toBe(false);
  });
});
