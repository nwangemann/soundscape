import { describe, expect, it } from 'vitest';
import type { Analysis, ChordEstimate, KeyEstimate } from '@/core/analysis.ts';
import type { ChordQuality } from '@/core/chord.ts';
import type { Mode } from '@/core/mode.ts';
import {
  PATH_LENGTH,
  circleCaption,
  circleIndex,
  circleLayout,
  circleMoment,
  momentTime,
  nextStart,
  position,
  ringOf,
  slotIndexOf,
  slotLabel,
} from './circle.ts';

const chord = (start: number, end: number, root: number, quality: ChordQuality): ChordEstimate => ({
  start,
  end,
  chord: { root, quality },
});
const rest = (start: number, end: number): ChordEstimate => ({ start, end, chord: null });
const key = (start: number, end: number, tonic: number, mode: Mode): KeyEstimate => ({
  start,
  end,
  tonic,
  mode,
});

/** Names of the shaded slots, outer ring first. */
const shaded = (analysis: Analysis, time: number) =>
  circleLayout(analysis, time)
    .slots.filter((s) => s.diatonic)
    .map((s) => s.name);

describe('position', () => {
  it('puts C at the top of the outer ring and A minor under it', () => {
    const c = position(0, 'outer');
    expect(c.x).toBeCloseTo(0.5);
    expect(c.y).toBeCloseTo(0.08);
    const a = position(9, 'inner');
    expect(a.x).toBeCloseTo(0.5);
    expect(a.y).toBeCloseTo(0.23);
  });

  it('runs clockwise in fifths: G right of the top, F left of it, F# at the bottom', () => {
    expect(position(7, 'outer').x).toBeGreaterThan(0.5);
    expect(position(5, 'outer').x).toBeLessThan(0.5);
    const fSharp = position(6, 'outer');
    expect(fSharp.x).toBeCloseTo(0.5);
    expect(fSharp.y).toBeCloseTo(0.92);
    expect(circleIndex(10, 'outer')).toBe(10); // Bb
  });
});

const ring = (quality: ChordQuality) => ringOf({ root: 0, quality });

describe('ringOf and slotIndexOf', () => {
  it('puts chords with a minor third inside, the rest outside', () => {
    expect(['min', 'min7', 'dim', 'dim7', 'hdim7'].map((q) => ring(q as ChordQuality))).toEqual(
      Array(5).fill('inner'),
    );
    expect(['maj', '7', 'maj7', 'aug', 'sus2', 'sus4'].map((q) => ring(q as ChordQuality))).toEqual(
      Array(6).fill('outer'),
    );
  });

  it('places G7 on outer G and B half-diminished on inner B', () => {
    expect(slotIndexOf({ root: 7, quality: '7' })).toBe(1);
    expect(slotIndexOf({ root: 11, quality: 'hdim7' })).toBe(12 + 2);
    expect(slotIndexOf({ root: 11, quality: 'min' })).toBe(12 + 2);
    expect(slotIndexOf(null)).toBeUndefined();
  });
});

describe('circleLayout', () => {
  const cChords = [chord(0, 2, 0, 'maj'), chord(2, 4, 7, '7'), chord(4, 6, 0, 'maj')];
  const cMajor: Analysis = { keys: [key(0, 100, 0, 'major')], chords: cChords };

  it('has all 24 slots, outer then inner, named in circle order', () => {
    const { slots } = circleLayout(cMajor, 0);
    expect(slots).toHaveLength(24);
    expect(slots.slice(0, 12).map((s) => s.name)).toEqual([
      'C',
      'G',
      'D',
      'A',
      'E',
      'B',
      'F#',
      'C#',
      'G#',
      'D#',
      'A#',
      'F',
    ]);
    expect(slots[12]?.name).toBe('Am');
    expect(slots.every((s, i) => s.ring === (i < 12 ? 'outer' : 'inner'))).toBe(true);
  });

  it('spells names with the flats of the key at the time', () => {
    const flat: Analysis = { keys: [key(0, 10, 5, 'major')], chords: [] };
    expect(
      circleLayout(flat, 0)
        .slots.slice(6, 11)
        .map((s) => s.name),
    ).toEqual(['Gb', 'Db', 'Ab', 'Eb', 'Bb']);
  });

  it('shades F C G and Dm Am Em in C major', () => {
    expect(shaded(cMajor, 1)).toEqual(['C', 'G', 'F', 'Am', 'Em', 'Dm']);
  });

  it('shades the same six in A minor, and in D dorian (parent C major)', () => {
    expect(shaded({ keys: [key(0, 10, 9, 'minor')] }, 1)).toEqual(shaded(cMajor, 1));
    expect(shaded({ keys: [key(0, 10, 2, 'dorian')] }, 1)).toEqual(shaded(cMajor, 1));
  });

  it('changes the shading at a modulation', () => {
    const modulating: Analysis = { keys: [key(0, 10, 0, 'major'), key(10, 20, 7, 'major')] };
    expect(shaded(modulating, 9.9)).toEqual(['C', 'G', 'F', 'Am', 'Em', 'Dm']);
    expect(shaded(modulating, 10)).toEqual(['C', 'G', 'D', 'Am', 'Em', 'Bm']);
  });

  it('shades nothing without a key', () => {
    expect(shaded({ chords: cChords }, 0)).toEqual([]);
  });

  it('marks used slots with their starts and the sounding slot', () => {
    const layout = circleLayout(cMajor, 3);
    const c = layout.slots[0];
    expect(c?.used).toBe(true);
    expect(c?.firstStart).toBe(0);
    expect(c?.starts).toEqual([0, 4]);
    expect(layout.slots[1]?.starts).toEqual([2]);
    expect(layout.slots[2]?.used).toBe(false);
    expect(layout.slots[2]?.firstStart).toBeUndefined();
    expect(layout.current).toBe(1);
  });

  it('has no current slot during a rest or after the chords', () => {
    const withRest: Analysis = { chords: [chord(0, 2, 0, 'maj'), rest(2, 4)] };
    expect(circleLayout(withRest, 3).current).toBeUndefined();
    expect(circleLayout(withRest, 9).current).toBeUndefined();
  });

  it('counts a chord again after a rest but joins chords that share a slot', () => {
    const analysis: Analysis = {
      chords: [chord(0, 1, 7, 'maj'), chord(1, 2, 7, '7'), rest(2, 3), chord(3, 4, 7, 'maj')],
    };
    expect(circleLayout(analysis, 0).slots[1]?.starts).toEqual([0, 3]);
    expect(circleLayout(analysis, 4).path).toEqual([]);
  });

  it('draws the path up to the time, newest move age 0', () => {
    const layout = circleLayout(cMajor, 4);
    expect(layout.path).toEqual([
      { from: 0, to: 1, age: 1 },
      { from: 1, to: 0, age: 0 },
    ]);
    expect(circleLayout(cMajor, 3).path).toEqual([{ from: 0, to: 1, age: 0 }]);
    expect(circleLayout(cMajor, 1).path).toEqual([]);
  });

  it('caps the path at the last 8 moves', () => {
    const roots = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
    const analysis: Analysis = { chords: roots.map((r, i) => chord(i, i + 1, r, 'maj')) };
    const path = circleLayout(analysis, 11.5).path;
    expect(path).toHaveLength(PATH_LENGTH);
    expect(path[0]).toEqual({ from: 3, to: 4, age: 7 });
    expect(path.at(-1)).toEqual({ from: 10, to: 11, age: 0 });
  });
});

describe('nextStart', () => {
  const slot = circleLayout(
    { chords: [chord(0, 1, 0, 'maj'), chord(1, 2, 7, 'maj'), chord(2, 3, 0, 'maj')] },
    0,
  ).slots[0];

  it('gives the first start after the time, wrapping to the first', () => {
    if (!slot) throw new Error('no slot');
    expect(nextStart(slot, 0)).toBe(2);
    expect(nextStart(slot, 2.5)).toBe(0);
  });

  it('is undefined for an unused slot', () => {
    const unused = circleLayout({}, 0).slots[5];
    if (!unused) throw new Error('no slot');
    expect(nextStart(unused, 0)).toBeUndefined();
  });
});

describe('circleMoment and momentTime', () => {
  const chords = [chord(1, 2, 0, 'maj'), chord(2, 3, 7, 'maj'), chord(4, 5, 9, 'min')];

  it('names the sounding chord, or how many chords have started when none sounds', () => {
    expect([0, 1, 2.5, 3.5, 4, 6].map((t) => circleMoment(chords, t))).toEqual([
      -1, 0, 1, -3, 2, -4,
    ]);
  });

  it('gives a time inside each moment', () => {
    for (const t of [0, 1, 2.5, 3.5, 4, 6]) {
      const moment = circleMoment(chords, t);
      expect(circleMoment(chords, momentTime(chords, moment))).toBe(moment);
    }
  });
});

describe('slotLabel and circleCaption', () => {
  const analysis: Analysis = {
    keys: [key(0, 10, 10, 'major')],
    chords: [chord(0, 1, 10, 'maj'), chord(1, 2, 7, 'min'), chord(2, 3, 10, 'maj')],
  };
  const { slots } = circleLayout(analysis, 0);

  it('reads the chord, how often it is played and when next', () => {
    const bFlat = slots[10];
    const gMinor = slots.find((s) => s.ring === 'inner' && s.root === 7);
    if (!bFlat || !gMinor) throw new Error('no slot');
    expect(slotLabel(bFlat, 0.5, true)).toBe('Bb major, twice, next at 0:02');
    expect(slotLabel(gMinor, 0, true)).toBe('G minor, once, next at 0:01');
    expect(slotLabel(slots[0] ?? bFlat, 0, true)).toBe('C major');
  });

  it('names the key in the caption, or leaves the shading out without one', () => {
    expect(circleCaption(analysis, 0)).toMatch(/^In Bb major: its six main chords are shaded\./);
    expect(circleCaption({}, 0)).not.toMatch(/shaded/);
  });
});
