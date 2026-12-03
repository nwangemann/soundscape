import { describe, expect, it } from 'vitest';
import { keepsLoop, loopOfChords, loopOfSection, sectionName, snapLoop, wrap } from './loop.ts';

/** Bars of 2 s from 0.5 s. */
const DOWNBEATS = [0.5, 2.5, 4.5, 6.5, 8.5, 10.5];

describe('snapLoop', () => {
  it('moves each bound to the nearest downbeat within half a bar', () => {
    expect(snapLoop(2.2, 6.9, DOWNBEATS)).toEqual({ start: 2.5, end: 6.5 });
  });

  it('leaves a bound more than half a bar from any downbeat', () => {
    expect(snapLoop(0.5, 14, DOWNBEATS)).toEqual({ start: 0.5, end: 14 });
  });

  it('takes the bounds in either order', () => {
    expect(snapLoop(6.9, 2.2, DOWNBEATS)).toEqual({ start: 2.5, end: 6.5 });
  });

  it('makes a short loop the bar it starts in', () => {
    expect(snapLoop(3.6, 4.2, DOWNBEATS)).toEqual({ start: 2.5, end: 4.5 });
    // A beat early still counts as the next bar.
    expect(snapLoop(4.1, 4.9, DOWNBEATS)).toEqual({ start: 4.5, end: 6.5 });
  });

  it('makes a loop at least one bar long', () => {
    // One beat at 4.6 snaps both bounds to 4.5; the end goes on to the next bar line.
    expect(snapLoop(4.6, 5.1, DOWNBEATS)).toEqual({ start: 4.5, end: 6.5 });
  });

  it('adds a bar past the last downbeat', () => {
    expect(snapLoop(10.4, 10.9, DOWNBEATS)).toEqual({ start: 10.5, end: 12.5 });
  });

  it('keeps the bounds without bars, at least one second apart', () => {
    expect(snapLoop(3.2, 7.7, undefined)).toEqual({ start: 3.2, end: 7.7 });
    expect(snapLoop(3.2, 3.5, [])).toEqual({ start: 3.2, end: 4.2 });
    expect(snapLoop(3.2, 3.5, [1])).toEqual({ start: 3.2, end: 4.2 });
  });

  it('uses the median bar, so one odd bar does not widen the reach', () => {
    // Bars of 2 s and one of 6 s: half a bar is 1 s, so 13 (1.5 s from 14.5) stays.
    expect(snapLoop(0.5, 13, [0.5, 2.5, 4.5, 6.5, 8.5, 14.5]).end).toBe(13);
  });
});

describe('loopOfSection', () => {
  it('snaps the section and names it by its label and time heard', () => {
    expect(loopOfSection({ start: 0.3, end: 6.4, label: 'A', occurrence: 1 }, DOWNBEATS)).toEqual({
      start: 0.5,
      end: 6.5,
      label: 'A',
    });
    expect(loopOfSection({ start: 6.4, end: 10.6, label: 'A', occurrence: 2 }, DOWNBEATS)).toEqual({
      start: 6.5,
      end: 10.5,
      label: 'A (2)',
    });
  });

  it('names sections as the practice bar shows them', () => {
    expect(sectionName({ label: 'B', occurrence: 3 })).toBe('B (3)');
  });
});

describe('loopOfChords', () => {
  const blocks = [
    { start: 0.5, end: 2.5, name: 'G' },
    { start: 2.5, end: 3.5, name: 'Em' },
    { start: 3.5, end: 4.5, name: 'C' },
    { start: 4.5, end: 6.5, name: 'D' },
  ];

  it('runs from the first chord through the last, in either order', () => {
    const forward = { start: 2.5, end: 6.5, label: 'Em to D' };
    expect(loopOfChords(blocks, 1, 3, DOWNBEATS)).toEqual(forward);
    expect(loopOfChords(blocks, 3, 1, DOWNBEATS)).toEqual(forward);
  });

  it('loops one short chord as the bar it is in', () => {
    expect(loopOfChords(blocks, 2, 2, DOWNBEATS)).toEqual({ start: 2.5, end: 4.5, label: 'C' });
  });

  it('gives nothing for a chord that is not there', () => {
    expect(loopOfChords(blocks, 1, 9, DOWNBEATS)).toBeUndefined();
  });
});

describe('wrap', () => {
  const loop = { start: 2, end: 6, label: 'A' };

  it('goes back to the start at the end, a hair early', () => {
    expect(wrap(5.98, loop)).toBeUndefined();
    expect(wrap(5.995, loop)).toBe(2);
    expect(wrap(6.3, loop)).toBe(2);
  });

  it('plays on without a loop', () => {
    expect(wrap(6.3, undefined)).toBeUndefined();
  });
});

describe('keepsLoop', () => {
  const loop = { start: 2, end: 6, label: 'A' };

  it('keeps the loop for a seek inside it, or a hair before its start', () => {
    expect(keepsLoop(4, loop)).toBe(true);
    expect(keepsLoop(1.98, loop)).toBe(true);
    expect(keepsLoop(6, loop)).toBe(true);
  });

  it('drops it for a seek outside', () => {
    expect(keepsLoop(1, loop)).toBe(false);
    expect(keepsLoop(6.5, loop)).toBe(false);
  });
});
