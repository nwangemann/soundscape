import { describe, expect, it } from 'vitest';
import { endingNumbers, playOrder, type MeasureMarks } from './repeats.ts';

/** Marks for `count` measures, the given ones set by index. */
function order(count: number, set: Record<number, MeasureMarks>): number[] {
  const marks = Array.from({ length: count }, (_, i) => set[i]);
  return playOrder(marks, count);
}

describe('playOrder', () => {
  it('plays a score without marks once, in order', () => {
    expect(order(3, {})).toEqual([0, 1, 2]);
    expect(playOrder([], 0)).toEqual([]);
  });

  it('plays a repeated section twice', () => {
    expect(order(4, { 1: { forward: true }, 2: { backward: 2 } })).toEqual([0, 1, 2, 1, 2, 3]);
  });

  it('goes back to the start when a repeat has no forward barline', () => {
    expect(order(3, { 1: { backward: 2 } })).toEqual([0, 1, 0, 1, 2]);
  });

  it('plays a section as many times as the repeat says', () => {
    expect(order(2, { 1: { backward: 3 } })).toEqual([0, 1, 0, 1, 0, 1]);
  });

  it('starts an unmarked second section after the first repeat', () => {
    expect(order(4, { 1: { backward: 2 }, 3: { backward: 2 } })).toEqual([0, 1, 0, 1, 2, 3, 2, 3]);
  });

  it('plays first and second endings on their passes', () => {
    expect(
      order(5, {
        0: { forward: true },
        2: { ending: [1], backward: 2 },
        3: { ending: [2] },
      }),
    ).toEqual([0, 1, 2, 0, 1, 3, 4]);
  });

  it('plays an ending over several passes and starts the next section after the endings', () => {
    expect(
      order(6, {
        1: { ending: [1, 2], backward: 3 },
        2: { ending: [3] },
        4: { backward: 2 },
      }),
    ).toEqual([0, 1, 0, 1, 0, 2, 3, 4, 3, 4, 5]);
  });

  it('plays an ending of several measures on its pass', () => {
    expect(
      order(5, {
        1: { ending: [1] },
        2: { ending: [1], backward: 2 },
        3: { ending: [2] },
      }),
    ).toEqual([0, 1, 2, 0, 3, 4]);
  });

  it('goes back to the start at D.C. and stops at Fine', () => {
    expect(order(4, { 1: { fine: true }, 3: { dacapo: true } })).toEqual([0, 1, 2, 3, 0, 1]);
  });

  it('plays to the end after D.C. when there is no Fine, taking the D.C. once', () => {
    expect(order(2, { 1: { dacapo: true } })).toEqual([0, 1, 0, 1]);
  });

  it('ignores Fine and To Coda before the jump', () => {
    expect(order(3, { 0: { fine: true, tocoda: 'coda' }, 2: { coda: 'coda' } })).toEqual([0, 1, 2]);
  });

  it('does not take repeats again after D.C., and plays the last ending', () => {
    expect(order(3, { 1: { backward: 2 }, 2: { dacapo: true } })).toEqual([0, 1, 0, 1, 2, 0, 1, 2]);
    expect(
      order(4, {
        1: { ending: [1], backward: 2 },
        2: { ending: [2] },
        3: { dacapo: true },
      }),
    ).toEqual([0, 1, 0, 2, 3, 0, 2, 3]);
  });

  it('takes a repeat marked after-jump again after D.C.', () => {
    expect(
      order(4, {
        1: { ending: [1], backward: 2, afterJump: true },
        2: { ending: [2] },
        3: { dacapo: true },
      }),
    ).toEqual([0, 1, 0, 2, 3, 0, 1, 0, 2, 3]);
  });

  it('goes back to the named segno at D.S. and on to the named coda', () => {
    expect(
      order(8, {
        1: { segno: 'segno' },
        2: { tocoda: 'coda' },
        4: { dalsegno: 'segno' },
        5: { segno: 'other' },
        6: { coda: 'coda' },
      }),
    ).toEqual([0, 1, 2, 3, 4, 1, 2, 6, 7]);
  });

  it('falls back to the only segno and coda when the names do not match', () => {
    expect(
      order(6, {
        1: { segno: 'yes' },
        2: { tocoda: 'yes' },
        3: { dalsegno: 'segno' },
        4: { coda: 'coda' },
      }),
    ).toEqual([0, 1, 2, 3, 1, 2, 4, 5]);
  });

  it('ignores a D.S. or To Coda with nowhere to go', () => {
    expect(order(3, { 1: { dalsegno: 'segno' } })).toEqual([0, 1, 2]);
    expect(
      order(4, { 0: { tocoda: 'coda' }, 1: { dacapo: true }, 2: { coda: 'a' }, 3: { coda: 'b' } }),
    ).toEqual([0, 1, 0, 1, 2, 3]);
  });

  it('stops a file that would play forever', () => {
    expect(order(1, { 0: { backward: 1e9 } })).toHaveLength(20);
    expect(order(1000, { 999: { backward: 1e9 } })).toHaveLength(10_000);
  });
});

describe('endingNumbers', () => {
  it('reads comma lists and ranges, dropping what is not a pass number', () => {
    expect(endingNumbers('1')).toEqual([1]);
    expect(endingNumbers('1, 2')).toEqual([1, 2]);
    expect(endingNumbers('1,2,')).toEqual([1, 2]);
    expect(endingNumbers('1-3')).toEqual([1, 2, 3]);
    expect(endingNumbers('3, 1')).toEqual([1, 3]);
    expect(endingNumbers('')).toEqual([]);
    expect(endingNumbers('0, x, 1.5')).toEqual([]);
  });
});
