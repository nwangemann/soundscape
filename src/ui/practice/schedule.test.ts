import { describe, expect, it } from 'vitest';
import {
  beatPeriod,
  clicksDue,
  countIn,
  contextTime,
  due,
  HIDDEN_LOOKAHEAD_SECONDS,
  lookahead,
  LOOKAHEAD_SECONDS,
  mediaTime,
  mixGains,
  notesDue,
  STRETCH_LAG_SECONDS,
  stretchLag,
  tickFrames,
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

describe('notesDue', () => {
  const NOTES = [
    { start: 0, end: 0.5, pitch: 43, velocity: 0.8 },
    { start: 0.5, end: 1.5, pitch: 55, velocity: 0.7 },
    { start: 1.5, end: 2, pitch: 59, velocity: 0.7 },
  ];

  it('keeps the notes starting in the window', () => {
    expect(notesDue({ notes: NOTES, from: 0.2, to: 1.5 }).map((n) => n.pitch)).toEqual([55]);
  });

  it('cuts a note held over the loop end and drops those after it', () => {
    const loop = { start: 0, end: 1, label: 'A' };
    expect(notesDue({ notes: NOTES, loop, from: 0, to: 2 })).toEqual([
      NOTES[0],
      { ...NOTES[1], end: 1 },
    ]);
  });
});

describe('mixGains', () => {
  it('plays both at full gain in the middle', () => {
    expect(mixGains(50, true)).toEqual({ song: 1, chords: 1 });
  });

  it('plays the chords alone at 100 and the song alone at 0', () => {
    expect(mixGains(100, true)).toEqual({ song: 0, chords: 1 });
    expect(mixGains(0, true)).toEqual({ song: 1, chords: 0 });
    expect(mixGains(75, true).song).toBeCloseTo(0.5);
  });

  it('leaves the song at full gain with the backing off', () => {
    expect(mixGains(100, false)).toEqual({ song: 1, chords: 0 });
  });
});

describe('lookahead', () => {
  it('queues 0.2 s ahead while the page shows and 1.5 s while it is hidden', () => {
    expect(lookahead(false)).toBe(LOOKAHEAD_SECONDS);
    expect(lookahead(true)).toBe(HIDDEN_LOOKAHEAD_SECONDS);
    expect(HIDDEN_LOOKAHEAD_SECONDS).toBeGreaterThan(1);
  });
});

describe('tickFrames', () => {
  it('turns 25 ms into frames at common sample rates', () => {
    expect(tickFrames(48_000, 0.025)).toBe(1200);
    expect(tickFrames(44_100, 0.025)).toBe(1103);
  });

  it('is never under one render quantum', () => {
    expect(tickFrames(8000, 0.001)).toBe(128);
  });
});

describe('beatPeriod', () => {
  it('takes the median gap around the playhead', () => {
    expect(beatPeriod([0, 0.5, 1, 1.5, 2.6, 3, 3.5], 0.7, 4)).toBeCloseTo(0.5);
  });

  it('reads the local tempo, not the whole file', () => {
    const beats = [0, 1, 2, 3, 4, 4.5, 5, 5.5, 6, 6.5];
    expect(beatPeriod(beats, 0.2, 3)).toBeCloseTo(1);
    expect(beatPeriod(beats, 5.2, 3)).toBeCloseTo(0.5);
  });

  it('uses the last gaps past the end of the beats', () => {
    expect(beatPeriod([0, 1, 2, 2.5, 3], 10, 2)).toBeCloseTo(0.5);
  });

  it('needs two beats', () => {
    expect(beatPeriod([], 0, 4)).toBeUndefined();
    expect(beatPeriod([1], 0, 4)).toBeUndefined();
  });
});

describe('countIn', () => {
  const beats = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];

  it('plays one bar of beats, the first accented', () => {
    const plan = countIn({ beats, beatsPerBar: 4, from: 0.5, rate: 1, at: 10 });
    expect(plan?.clicks.map((c) => c.time)).toEqual([10, 10.5, 11, 11.5]);
    expect(plan?.clicks.map((c) => c.accent)).toEqual([true, false, false, false]);
  });

  it('starts the song so its next beat follows the bar', () => {
    // From a beat: the song starts on the beat after the bar's last click.
    expect(countIn({ beats, beatsPerBar: 4, from: 0.5, rate: 1, at: 10 })?.start).toBeCloseTo(12);
    // 0.2 s before a beat: the song starts 0.2 s early, so the beat lands at 12.
    expect(countIn({ beats, beatsPerBar: 4, from: 0.3, rate: 1, at: 10 })?.start).toBeCloseTo(11.8);
  });

  it('starts the song when the bar ends from a silent intro', () => {
    const late = [3, 3.5, 4, 4.5, 5];
    expect(countIn({ beats: late, beatsPerBar: 4, from: 0, rate: 1, at: 10 })?.start).toBeCloseTo(
      12,
    );
  });

  it('slows with the song', () => {
    const plan = countIn({ beats, beatsPerBar: 3, from: 0.4, rate: 0.5, at: 2 });
    expect(plan?.clicks.map((c) => c.time)).toEqual([2, 3, 4]);
    // The beat 0.1 media seconds ahead is 0.2 s of context time ahead at half speed.
    expect(plan?.start).toBeCloseTo(4.8);
  });

  it('counts beats per bar even without downbeats', () => {
    expect(countIn({ beats, beatsPerBar: 3, from: 1, rate: 1, at: 0 })?.clicks).toHaveLength(3);
  });

  it('gives no count-in without a tempo', () => {
    expect(countIn({ beats: [1], beatsPerBar: 4, from: 0, rate: 1, at: 0 })).toBeUndefined();
  });
});
