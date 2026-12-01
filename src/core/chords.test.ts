import { describe, expect, it } from 'vitest';
import { chordLabel } from './chord';
import type { Chromagram } from './chroma';
import { chordTemplates, segmentBoundaries, trackChords } from './chords';

const HOP = 0.1;

/** A chromagram holding each pitch-class set for the given seconds; `[]` is silence. */
function chromagramOf(parts: readonly { pcs: readonly number[]; seconds: number }[]): Chromagram {
  const frames: Float64Array[] = [];
  for (const { pcs, seconds } of parts) {
    for (let i = 0; i < Math.round(seconds / HOP); i++) {
      const frame = new Float64Array(12).fill(pcs.length > 0 ? 0.05 : 0);
      for (const pc of pcs) frame[pc] = 1;
      frames.push(frame);
    }
  }
  return { frames, hop: HOP, offset: 0 };
}

const labels = (chords: ReturnType<typeof trackChords>) =>
  chords.map((c) => (c.chord ? chordLabel(c.chord) : 'N'));

const beatsEvery = (period: number, from: number, to: number) =>
  Array.from({ length: Math.floor((to - from) / period) + 1 }, (_, i) => from + i * period);

/** Chords without their confidence. */
const strip = (chords: ReturnType<typeof trackChords>) =>
  chords.map(({ start, end, chord }) => ({ start, end, chord }));

describe('segmentBoundaries', () => {
  it('extends the beats to the start and end with the beat period', () => {
    expect(segmentBoundaries([1, 1.5, 2, 2.5], 3.6)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.6]);
  });

  it('falls back to half-second steps without beats', () => {
    expect(segmentBoundaries([], 2)).toEqual([0, 0.5, 1, 1.5, 2]);
  });
});

/** Pitch classes a template uses. */
const nonzero = (t: Float64Array) => [...t.keys()].filter((i) => (t[i] ?? 0) > 0);

describe('chordTemplates', () => {
  it('gives major labels a major- and a dominant-seventh variant, minor labels a minor seventh', () => {
    const templates = chordTemplates(0.5, 0.75);
    expect(templates).toHaveLength(24);
    expect(templates[7]?.map(nonzero)).toEqual([
      [2, 7, 11],
      [2, 6, 7, 11],
      [2, 5, 7, 11],
    ]);
    expect(templates[12 + 9]?.map(nonzero)).toEqual([
      [0, 4, 9],
      [0, 4, 7, 9],
    ]);
    for (const variant of templates.flat()) expect(Math.hypot(...variant)).toBeCloseTo(1, 12);
  });

  it('keeps plain triads only when the seventh weights are 0', () => {
    expect(chordTemplates(0, 0).every((variants) => variants.length === 1)).toBe(true);
  });
});

describe('trackChords', () => {
  it('reads a Cmaj7 voicing as C, where plain triads hear E minor', () => {
    const frame = new Float64Array(12);
    [frame[0], frame[4], frame[7], frame[11]] = [0.9, 1, 1, 1];
    const chroma: Chromagram = {
      frames: Array.from({ length: 20 }, () => frame),
      hop: HOP,
      offset: 0,
    };
    expect(labels(trackChords(chroma, []))).toEqual(['C:maj']);
    const plain = { seventhWeight: 0, dominantWeight: 0 };
    expect(labels(trackChords(chroma, [], plain))).toEqual(['E:min']);
  });

  it('reads I–IV–V–I in C with beats', () => {
    const chroma = chromagramOf([
      { pcs: [0, 4, 7], seconds: 2 },
      { pcs: [5, 9, 0], seconds: 2 },
      { pcs: [7, 11, 2], seconds: 2 },
      { pcs: [0, 4, 7], seconds: 2 },
    ]);
    const chords = trackChords(chroma, beatsEvery(0.5, 0.5, 7.5));
    expect(labels(chords)).toEqual(['C:maj', 'F:maj', 'G:maj', 'C:maj']);
    expect(chords.map((c) => c.start)).toEqual([0, 2, 4, 6]);
    expect(chords.at(-1)?.end).toBeCloseTo(8, 9);
  });

  it('tells minor from major by the third, without beats', () => {
    const chroma = chromagramOf([
      { pcs: [9, 0, 4], seconds: 2 },
      { pcs: [2, 5, 9], seconds: 2 },
      { pcs: [4, 8, 11], seconds: 2 },
    ]);
    expect(labels(trackChords(chroma, []))).toEqual(['A:min', 'D:min', 'E:maj']);
  });

  it('labels silence as no chord', () => {
    const chroma = chromagramOf([
      { pcs: [], seconds: 1 },
      { pcs: [7, 11, 2], seconds: 2 },
      { pcs: [], seconds: 1 },
    ]);
    expect(labels(trackChords(chroma, []))).toEqual(['N', 'G:maj', 'N']);
  });

  it('holds a chord through a single stray segment when changing costs more', () => {
    const chroma = chromagramOf([
      { pcs: [0, 4, 7], seconds: 2 },
      { pcs: [0, 4, 9], seconds: 0.5 },
      { pcs: [0, 4, 7], seconds: 2 },
    ]);
    expect(labels(trackChords(chroma, [], { switchCost: 0 }))).toContain('A:min');
    expect(labels(trackChords(chroma, [], { switchCost: 1 }))).toEqual(['C:maj']);
  });

  it('is fully confident of a clean triad and of silence', () => {
    const chroma = chromagramOf([
      { pcs: [], seconds: 1 },
      { pcs: [7, 11, 2], seconds: 2 },
    ]);
    expect(trackChords(chroma, []).map((c) => c.confidence)).toEqual([1, 1]);
  });

  it('has no confidence in a fifth without a third, which fits major and minor alike', () => {
    const chroma = chromagramOf([{ pcs: [0, 7], seconds: 2 }]);
    const [chord] = trackChords(chroma, []);
    expect(chord?.confidence).toBe(0);
  });

  it('is less sure of a chord held through a beat that fits another chord better', () => {
    const steady = chromagramOf([{ pcs: [0, 4, 7], seconds: 4.5 }]);
    const stray = chromagramOf([
      { pcs: [0, 4, 7], seconds: 2 },
      { pcs: [0, 4, 9], seconds: 0.5 },
      { pcs: [0, 4, 7], seconds: 2 },
    ]);
    const options = { switchCost: 1, confidenceMargin: 1 };
    const [held] = trackChords(stray, [], options);
    const [clean] = trackChords(steady, [], options);
    expect(labels([held ?? { start: 0, end: 0, chord: null }])).toEqual(['C:maj']);
    expect(held?.confidence).toBeLessThan(clean?.confidence ?? 0);
  });

  it('is unsure of "N" on a beat just under the silence threshold', () => {
    const chroma = chromagramOf([
      { pcs: [0, 4, 7], seconds: 2 },
      { pcs: [], seconds: 1 },
    ]);
    // A faint tail: 4% of the chord's energy, just under the 5% threshold.
    const tail = chroma.frames.slice(20);
    const loudSum = (chroma.frames[0] ?? new Float64Array(12)).reduce((a, b) => a + b, 0);
    for (const frame of tail) frame.fill(0.04 * (loudSum / 12));
    const [, quiet] = trackChords(chroma, []);
    expect(quiet?.chord).toBeNull();
    expect(quiet?.confidence).toBeLessThan(0.3);
  });

  it('reports the same chords whatever the confidence scale', () => {
    const chroma = chromagramOf([
      { pcs: [9, 0, 4], seconds: 2 },
      { pcs: [0, 4, 7, 9], seconds: 2 },
      { pcs: [4, 8, 11], seconds: 2 },
    ]);
    expect(strip(trackChords(chroma, [], { confidenceMargin: 0.01 }))).toEqual(
      strip(trackChords(chroma, [])),
    );
    for (const c of trackChords(chroma, [])) {
      expect(c.confidence).toBeGreaterThanOrEqual(0);
      expect(c.confidence).toBeLessThanOrEqual(1);
    }
  });

  it('returns nothing for an empty chromagram', () => {
    expect(trackChords({ frames: [], hop: HOP, offset: 0 }, [])).toEqual([]);
  });
});
