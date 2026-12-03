import { describe, expect, it } from 'vitest';
import { DECAY_SECONDS, decayedLevel, frequency, harmonicAmplitudes, notePeak } from './voice.ts';

describe('harmonicAmplitudes', () => {
  it('has no DC term and ten harmonics falling as 1/k^1.5', () => {
    const amplitudes = harmonicAmplitudes();
    expect(amplitudes).toHaveLength(11);
    expect(amplitudes[0]).toBe(0);
    expect(amplitudes[1]).toBe(1);
    expect(amplitudes[4]).toBeCloseTo(1 / 8);
    expect(amplitudes[10]).toBeCloseTo(10 ** -1.5);
  });
});

describe('envelope', () => {
  it('scales the peak by velocity, clamped to 0–1', () => {
    expect(notePeak(1)).toBeCloseTo(2 * notePeak(0.5));
    expect(notePeak(2)).toBe(notePeak(1));
    expect(notePeak(-1)).toBe(0);
  });

  it('decays by 1/e every time constant', () => {
    expect(decayedLevel(1, 0)).toBe(1);
    expect(decayedLevel(1, DECAY_SECONDS)).toBeCloseTo(Math.exp(-1));
  });
});

describe('frequency', () => {
  it('tunes A4 to 440 Hz and doubles by the octave', () => {
    expect(frequency(69)).toBe(440);
    expect(frequency(57)).toBeCloseTo(220);
    expect(frequency(60)).toBeCloseTo(261.63, 1);
  });
});
