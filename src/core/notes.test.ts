import { describe, expect, it } from 'vitest';
import { noteChromagram } from './notes';

describe('noteChromagram', () => {
  it('adds each note to its pitch class, by velocity and the share of the frame it sounds', () => {
    const chroma = noteChromagram(
      [
        { start: 0, end: 1, pitch: 60, velocity: 1 },
        { start: 0.5, end: 1, pitch: 76, velocity: 0.5 },
        { start: 0.25, end: 0.75, pitch: 43, velocity: 1 },
      ],
      1,
      0.5,
      [1],
    );
    expect(chroma.hop).toBe(0.5);
    expect(chroma.offset).toBe(0.25);
    expect(chroma.frames.map((f) => [f[0], f[4], f[7]])).toEqual([
      [1, 0, 0.5],
      [1, 0.5, 0.5],
    ]);
  });

  it('adds overtones: the third harmonic a fifth up, the fifth harmonic a third up', () => {
    const [frame] = noteChromagram(
      [{ start: 0, end: 1, pitch: 60, velocity: 1 }],
      1,
      1,
      [1, 0.5, 0.25, 0.2, 0.1],
    ).frames;
    expect(frame?.[0]).toBeCloseTo(1 + 0.5 + 0.2);
    expect(frame?.[7]).toBeCloseTo(0.25);
    expect(frame?.[4]).toBeCloseTo(0.1);
  });
});
