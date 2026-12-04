import { describe, expect, it } from 'vitest';
import { downsample, Fft, hann } from './dsp';

const sine = (hz: number, rate: number, seconds: number) =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) =>
    Math.sin((2 * Math.PI * hz * i) / rate),
  );

const rms = (x: Float32Array, from = 0) => {
  let sum = 0;
  for (let i = from; i < x.length; i++) sum += (x[i] ?? 0) ** 2;
  return Math.sqrt(sum / (x.length - from));
};

describe('Fft', () => {
  it('puts a sine in its bin', () => {
    const fft = new Fft(1024);
    const out = new Float64Array(513);
    fft.magnitudes(sine(100 * (8000 / 1024), 8000, 1), 0, new Float64Array(1024).fill(1), out);
    const peak = out.indexOf(Math.max(...out));
    expect(peak).toBe(100);
    expect(out[peak]).toBeCloseTo(512, 3);
    expect(out[50]).toBeLessThan(1e-6);
  });

  it('treats samples outside the input as zero', () => {
    const fft = new Fft(8);
    const out = new Float64Array(5);
    fft.magnitudes(Float32Array.from([1]), -3, new Float64Array(8).fill(1), out);
    expect([...out]).toEqual([1, 1, 1, 1, 1].map((v) => expect.closeTo(v, 12)));
  });

  it('rejects sizes that are not powers of two', () => {
    expect(() => new Fft(1000)).toThrow(RangeError);
  });
});

describe('hann', () => {
  it('starts at zero and peaks at one in the middle', () => {
    const w = hann(8);
    expect(w[0]).toBe(0);
    expect(w[4]).toBeCloseTo(1, 12);
  });
});

const rateAfter = (rate: number) =>
  downsample({ samples: new Float32Array(rate), sampleRate: rate }).sampleRate;

describe('downsample', () => {
  it('picks the smallest whole factor that reaches 12 kHz or below', () => {
    expect(rateAfter(44100)).toBe(11025);
    expect(rateAfter(48000)).toBe(12000);
    expect(rateAfter(22050)).toBe(11025);
    expect(rateAfter(11025)).toBe(11025);
  });

  it('keeps a tone below the cutoff and removes one above it', () => {
    const keep = downsample({ samples: sine(440, 44100, 0.5), sampleRate: 44100 });
    const drop = downsample({ samples: sine(8000, 44100, 0.5), sampleRate: 44100 });
    expect(rms(keep.samples, 200)).toBeCloseTo(Math.SQRT1_2, 2);
    expect(rms(drop.samples, 200)).toBeLessThan(0.01);
  });

  it('reads across the ends when the audio wraps', () => {
    // A sine of a whole number of periods: wrapped, the first samples match the middle ones.
    const samples = sine(441, 44100, 1);
    const plain = downsample({ samples, sampleRate: 44100 }).samples;
    const wrapped = downsample({ samples, sampleRate: 44100 }, undefined, true).samples;
    expect(wrapped).toHaveLength(plain.length);
    const period = 11025 / 441;
    expect(wrapped[0]).toBeCloseTo(wrapped[period] ?? NaN, 3);
    expect(Math.abs((plain[0] ?? 0) - (plain[period] ?? 0))).toBeGreaterThan(0.01);
    expect(wrapped[Math.floor(plain.length / 2)]).toBeCloseTo(
      plain[Math.floor(plain.length / 2)] ?? NaN,
      6,
    );
  });
});
