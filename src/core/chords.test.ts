import { describe, expect, it } from 'vitest';
import { chordLabel } from './chord';
import type { Chromagram } from './chroma';
import { segmentBoundaries, trackChords } from './chords';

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

describe('segmentBoundaries', () => {
  it('extends the beats to the start and end with the beat period', () => {
    expect(segmentBoundaries([1, 1.5, 2, 2.5], 3.6)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.6]);
  });

  it('falls back to half-second steps without beats', () => {
    expect(segmentBoundaries([], 2)).toEqual([0, 0.5, 1, 1.5, 2]);
  });
});

describe('trackChords', () => {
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

  it('returns nothing for an empty chromagram', () => {
    expect(trackChords({ frames: [], hop: HOP, offset: 0 }, [])).toEqual([]);
  });
});
