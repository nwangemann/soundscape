import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../core/pitch';
import { render } from './synth';

const RATE = 22050;

/** Magnitude of one frequency in a stretch of samples (Goertzel). */
function magnitude(samples: Float32Array, hz: number, from: number, to: number): number {
  const w = (2 * Math.PI * hz) / RATE;
  let re = 0;
  let im = 0;
  for (let i = from; i < to; i++) {
    re += (samples[i] ?? 0) * Math.cos(w * i);
    im += (samples[i] ?? 0) * Math.sin(w * i);
  }
  return Math.hypot(re, im) / (to - from);
}

describe('render', () => {
  const notes = [60, 64, 67].map((midi) => ({ start: 0.1, duration: 1, midi, velocity: 0.8 }));
  const audio = render({ notes, drums: [] }, 1.5, RATE);

  it('is silent before the first note and normalised to 0.9', () => {
    expect(Math.max(...audio.subarray(0, Math.floor(0.1 * RATE)).map(Math.abs))).toBe(0);
    expect(Math.max(...audio.map(Math.abs))).toBeCloseTo(0.9, 6);
  });

  it('puts energy at the chord’s pitches and not at others', () => {
    const from = Math.floor(0.2 * RATE);
    const to = Math.floor(0.9 * RATE);
    const at = (midi: number) => magnitude(audio, midiToFrequency(midi), from, to);
    const quietest = Math.min(at(60), at(64), at(67));
    for (const outside of [61, 62, 63, 65, 66, 68]) expect(at(outside)).toBeLessThan(quietest / 10);
  });

  it('is deterministic, drums included', () => {
    const drums = [{ time: 0.2, kind: 'snare' as const, velocity: 1 }];
    expect(render({ notes, drums }, 1.5, RATE)).toEqual(render({ notes, drums }, 1.5, RATE));
  });
});
