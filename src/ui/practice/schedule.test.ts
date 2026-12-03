import { describe, expect, it } from 'vitest';
import {
  clicksDue,
  contextTime,
  due,
  mediaTime,
  STRETCH_LAG_SECONDS,
  stretchLag,
} from './schedule.ts';

const BEATS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
const DOWNBEATS = [0.5, 2.5];

describe('contextTime', () => {
  it('maps media time to context time at normal speed', () => {
    expect(contextTime({ media: 10, context: 2, rate: 1 }, 10.5)).toBeCloseTo(2.5);
  });

  it('stretches media time at half speed', () => {
    expect(contextTime({ media: 10, context: 2, rate: 0.5 }, 10.5)).toBeCloseTo(3);
  });

  it('is undone by mediaTime', () => {
    const sync = { media: 4, context: 7, rate: 0.75 };
    expect(mediaTime(sync, contextTime(sync, 5.2))).toBeCloseTo(5.2);
  });
});

describe('due', () => {
  it('keeps the times from the start up to but not including the end', () => {
    expect(due(BEATS, 1, 2)).toEqual([1, 1.5]);
  });

  it('is empty for an empty or out-of-range window', () => {
    expect(due(BEATS, 2, 2)).toEqual([]);
    expect(due(BEATS, 5, 9)).toEqual([]);
    expect(due([], 0, 9)).toEqual([]);
  });
});

describe('clicksDue', () => {
  it('accents the downbeats', () => {
    expect(clicksDue({ beats: BEATS, downbeats: DOWNBEATS, from: 2, to: 3.1 })).toEqual([
      { time: 2, accent: false },
      { time: 2.5, accent: true },
      { time: 3, accent: false },
    ]);
  });

  it('accents nothing without downbeats', () => {
    expect(clicksDue({ beats: BEATS, from: 0, to: 1 })).toEqual([{ time: 0.5, accent: false }]);
  });

  it('never schedules at or past the loop end', () => {
    const loop = { start: 0.5, end: 2.5, label: 'A' };
    expect(clicksDue({ beats: BEATS, downbeats: DOWNBEATS, loop, from: 1.8, to: 3 })).toEqual([
      { time: 2, accent: false },
    ]);
  });
});

describe('stretchLag', () => {
  it('is zero at normal speed and faster', () => {
    expect(stretchLag(1)).toBe(0);
    expect(stretchLag(2)).toBe(0);
  });

  it('grows as playback slows', () => {
    expect(stretchLag(0.5)).toBeCloseTo(STRETCH_LAG_SECONDS);
    expect(stretchLag(0.75)).toBeCloseTo(STRETCH_LAG_SECONDS / 3);
  });
});
