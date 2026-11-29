import { describe, expect, it } from 'vitest';
import { render } from '../testset/synth';
import { chromagram } from './chroma';

describe('chromagram', () => {
  const notes = [48, 64, 67, 72].map((midi) => ({ start: 0, duration: 2, midi, velocity: 0.8 }));
  const audio = { samples: render({ notes, drums: [] }, 2.2, 22050), sampleRate: 22050 };
  const chroma = chromagram(audio);

  it('steps about every 85 ms', () => {
    expect(chroma.hop).toBeGreaterThan(0.07);
    expect(chroma.hop).toBeLessThan(0.1);
    expect(chroma.frames.length).toBe(Math.ceil(2.2 / chroma.hop));
  });

  it('finds C, E and G in a C major chord', () => {
    const middle = chroma.frames[Math.round(1 / chroma.hop)] ?? new Float64Array(12);
    const top = [...middle]
      .map((v, pc) => [v, pc] as const)
      .toSorted((a, b) => b[0] - a[0])
      .slice(0, 3)
      .map(([, pc]) => pc)
      .toSorted((a, b) => a - b);
    expect(top).toEqual([0, 4, 7]);
  });
});
