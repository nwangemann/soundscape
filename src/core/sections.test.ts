import { describe, expect, it } from 'vitest';
import type { Chromagram } from './chroma';
import {
  checkerboardNovelty,
  findSections,
  pickBoundaries,
  recurrence,
  smoothDiagonals,
  snapToDownbeats,
  structureFeatures,
} from './sections';

const HOP = 0.1;
const BEAT = 0.5;

/** Triads as pitch classes. */
const TRIADS: Record<string, readonly number[]> = {
  C: [0, 4, 7],
  Dm: [2, 5, 9],
  Em: [4, 7, 11],
  F: [5, 9, 0],
  G: [7, 11, 2],
  Am: [9, 0, 4],
  Bb: [10, 2, 5],
  Eb: [3, 7, 10],
};

/** A chromagram playing each chord for one bar of four half-second beats. */
function chromagramOf(chords: readonly string[]): Chromagram {
  const frames: Float64Array[] = [];
  for (const name of chords) {
    for (let i = 0; i < Math.round((4 * BEAT) / HOP); i++) {
      const frame = new Float64Array(12).fill(0.05);
      for (const pc of TRIADS[name] ?? []) frame[pc] = 1;
      frames.push(frame);
    }
  }
  return { frames, hop: HOP, offset: 0 };
}

const beatsFor = (chromagram: Chromagram) =>
  Array.from(
    { length: Math.floor((chromagram.frames.length * HOP) / BEAT) - 1 },
    (_, i) => (i + 1) * BEAT,
  );

/**
 * A verse that plays its four-bar progression twice, and an eight-bar chorus. The chorus ends on G,
 * so no chord is held across a boundary (a held chord blurs where the section turns).
 */
const VERSE = ['C', 'Am', 'F', 'G', 'C', 'Am', 'F', 'G'];
const CHORUS = ['F', 'G', 'Em', 'Am', 'Dm', 'G', 'C', 'G'];
/** Eight bars without an inner repeat. */
const A = ['C', 'Am', 'F', 'G', 'C', 'Em', 'Dm', 'G'];
const B = ['F', 'F', 'Bb', 'Bb', 'Eb', 'Eb', 'G', 'G'];

/** A two-block matrix: 1 within each block of `size`, 0 across. */
const blocks = (size: number) =>
  Array.from({ length: 2 * size }, (_row, i) =>
    Float64Array.from({ length: 2 * size }, (_, j) => (i < size === j < size ? 1 : 0)),
  );

describe('smoothDiagonals', () => {
  it('averages each entry with its neighbours along the diagonal', () => {
    const matrix = [Float64Array.of(1, 0, 0), Float64Array.of(0, 0, 0), Float64Array.of(0, 0, 1)];
    const smooth = smoothDiagonals(matrix, 2);
    expect(smooth[1]?.[1]).toBeCloseTo(0.5);
    expect(smooth[2]?.[2]).toBeCloseTo(0.5);
    expect(smooth[0]?.[0]).toBeCloseTo(1);
    expect(smooth[0]?.[2]).toBeCloseTo(0);
  });
});

describe('checkerboardNovelty', () => {
  it('peaks where one homogeneous block gives way to another', () => {
    const matrix = blocks(8);
    const novelty = checkerboardNovelty(16, (i, j) => matrix[i]?.[j] ?? 0, 4);
    expect(novelty).toHaveLength(17);
    expect(novelty[8]).toBeCloseTo(0.5);
    const peak = novelty.indexOf(Math.max(...novelty));
    expect(peak).toBe(8);
    expect(novelty[4]).toBeCloseTo(0);
  });
});

describe('pickBoundaries', () => {
  it('keeps the strongest peaks above the threshold, apart from each other and the ends', () => {
    const novelty = new Float64Array(41);
    novelty[2] = 0.9; // too close to the start
    novelty[12] = 0.5;
    novelty[14] = 0.6; // beats 12, which is too close
    novelty[28] = 0.3;
    novelty[34] = 0.05; // below the threshold
    expect(pickBoundaries(novelty, 0.1, 8)).toEqual([14, 28]);
  });
});

describe('recurrence', () => {
  it('links beats that are each other’s nearest neighbours, never a beat to itself', () => {
    const matrix = [
      Float64Array.of(1, 0.9, 0.1, 0.2),
      Float64Array.of(0.9, 1, 0.3, 0.1),
      Float64Array.of(0.1, 0.3, 1, 0.8),
      Float64Array.of(0.2, 0.1, 0.8, 1),
    ];
    const rec = recurrence(matrix, 1);
    expect(rec.map((row) => [...row])).toEqual([
      [0, 1, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 1],
      [0, 0, 1, 0],
    ]);
  });
});

describe('structureFeatures', () => {
  it('describes each beat by the lags at which it recurs', () => {
    // Beats 0–1 recur with beats 2–3 (lag +2), and beats 2–3 with beats 0–1 (lag -2).
    const rec = [
      Uint8Array.of(0, 0, 1, 0),
      Uint8Array.of(0, 0, 0, 1),
      Uint8Array.of(1, 0, 0, 0),
      Uint8Array.of(0, 1, 0, 0),
    ];
    const features = structureFeatures(rec, 0);
    const later = [0, 0, 0, 0, 0, 1, 0];
    const earlier = [0, 1, 0, 0, 0, 0, 0];
    expect(features.map((row) => [...row])).toEqual([later, later, earlier, earlier]);
  });
});

describe('findSections', () => {
  it('finds the boundaries of a verse–chorus form and labels the repeats alike', () => {
    const chromagram = chromagramOf([...VERSE, ...CHORUS, ...VERSE, ...CHORUS]);
    const sections = findSections(chromagram, beatsFor(chromagram));
    const starts = sections.map((s) => s.start);
    // The verse may be split at its own repeat; every boundary of the form is found.
    for (const boundary of [16, 32, 48]) expect(starts).toContain(boundary);
    const at = (t: number) => sections.find((s) => s.start <= t && t < s.end)?.label;
    expect(at(20)).toBe(at(52));
    expect(at(4)).toBe(at(36));
    expect(at(4)).not.toBe(at(20));
    expect(sections.at(-1)?.end).toBeCloseTo(64);
  });

  it('reads a strict ABAB as one passage played twice', () => {
    // Repetition cannot tell A from the B that always follows it: a known limit.
    const chromagram = chromagramOf([...A, ...B, ...A, ...B]);
    const sections = findSections(chromagram, beatsFor(chromagram));
    expect(sections.map(({ start, label }) => [start, label])).toEqual([
      [0, 'A'],
      [32, 'A'],
    ]);
  });

  it('splits a section from its own repeat (AABA)', () => {
    const chromagram = chromagramOf([...A, ...A, ...B, ...A]);
    const sections = findSections(chromagram, beatsFor(chromagram));
    expect(sections.map((s) => s.label)).toEqual(['A', 'A', 'B', 'A']);
    expect(sections.map((s) => s.start)).toEqual([0, 16, 32, 48]);
  });

  it('returns one section for music too short to hold two', () => {
    const chromagram = chromagramOf(A);
    const sections = findSections(chromagram, beatsFor(chromagram));
    expect(sections).toEqual([{ start: 0, end: 16, label: 'A' }]);
  });

  it('returns nothing for an empty chromagram', () => {
    expect(findSections({ frames: [], hop: HOP, offset: 0 }, [])).toEqual([]);
  });
});

const section = (start: number, end: number, label: string) => ({ start, end, label });

describe('snapToDownbeats', () => {
  const bars = [0, 2, 4, 6, 8, 10];

  it('moves inner boundaries to the nearest downbeat within the limit', () => {
    const sections = [section(0, 3.8, 'A'), section(3.8, 10, 'B')];
    expect(snapToDownbeats(sections, bars, 1)).toEqual([section(0, 4, 'A'), section(4, 10, 'B')]);
  });

  it('leaves a boundary with no downbeat close enough', () => {
    const sections = [section(0, 5, 'A'), section(5, 10, 'B')];
    expect(snapToDownbeats(sections, bars, 0.5)).toEqual(sections);
  });

  it('keeps the outer edges where they are', () => {
    const sections = [section(0.3, 4.2, 'A'), section(4.2, 10.4, 'B')];
    expect(snapToDownbeats(sections, bars, 1)).toEqual([
      section(0.3, 4, 'A'),
      section(4, 10.4, 'B'),
    ]);
  });

  it('drops sections left empty and merges equal neighbours', () => {
    const sections = [section(0, 3.9, 'A'), section(3.9, 4.3, 'B'), section(4.3, 10, 'A')];
    expect(snapToDownbeats(sections, bars, 1)).toEqual([section(0, 10, 'A')]);
  });

  it('keeps a section and its repeat apart', () => {
    const sections = [section(0, 4.2, 'A'), section(4.2, 10, 'A')];
    expect(snapToDownbeats(sections, bars, 1)).toEqual([section(0, 4, 'A'), section(4, 10, 'A')]);
  });

  it('returns the sections unchanged without downbeats', () => {
    const sections = [section(0, 3.8, 'A'), section(3.8, 10, 'B')];
    expect(snapToDownbeats(sections, [], 1)).toEqual(sections);
  });
});
