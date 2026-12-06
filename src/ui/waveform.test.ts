import { describe, expect, it } from 'vitest';
import { barHue, waveformBars } from './waveform.ts';

describe('waveformBars', () => {
  it('takes the loudest value of each span', () => {
    const bars = waveformBars([1, 0.2, 0.5, 0.1], 2);
    expect(bars).toHaveLength(2);
    expect(bars[0]).toBe(1);
    expect(bars[1]).toBeCloseTo(0.5 ** 0.6);
  });

  it('lifts quiet values and keeps a floor under silence', () => {
    const [quiet, silent] = waveformBars([0.1, 0], 2);
    expect(quiet).toBeGreaterThan(0.1);
    expect(silent).toBe(0.03);
  });

  it('draws no more bars than there are values, and none for an empty envelope', () => {
    expect(waveformBars(new Float32Array([0.5, 1, 0.5]), 100)).toHaveLength(3);
    expect(waveformBars(new Float32Array(0), 100)).toEqual([]);
    expect(waveformBars([1, 1], 0)).toEqual([]);
  });
});

describe('barHue', () => {
  it('sweeps 160 degrees along the file and wraps', () => {
    expect(barHue(255, 0)).toBe(255);
    expect(barHue(255, 1)).toBe(55);
  });
});
