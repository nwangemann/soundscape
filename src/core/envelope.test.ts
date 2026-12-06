import { describe, expect, it } from 'vitest';
import { ENVELOPE_BUCKETS, loudnessEnvelope } from './envelope.ts';

describe('loudnessEnvelope', () => {
  it('gives one RMS level per bucket, scaled to the loudest', () => {
    const samples = new Float32Array([0.5, -0.5, 0.25, -0.25, 0, 0]);
    expect(Array.from(loudnessEnvelope(samples, 3))).toEqual([1, 0.5, 0]);
  });

  it('follows the shape of a quiet start and a loud end', () => {
    const samples = new Float32Array(48000);
    for (let i = 0; i < samples.length; i++)
      samples[i] = Math.sin(i / 10) * (i < samples.length / 2 ? 0.1 : 0.8);
    const envelope = loudnessEnvelope(samples);
    expect(envelope).toHaveLength(ENVELOPE_BUCKETS);
    expect(envelope[10]).toBeCloseTo(0.125, 1);
    expect(envelope[500]).toBeCloseTo(1, 1);
    expect(Math.max(...envelope)).toBe(1);
  });

  it('covers every sample when the length does not divide evenly', () => {
    const samples = new Float32Array(7).fill(0.3);
    const envelope = loudnessEnvelope(samples, 3);
    expect(Array.from(envelope)).toEqual([1, 1, 1]);
  });

  it('gives one value per sample when there are fewer samples than buckets', () => {
    expect(loudnessEnvelope(new Float32Array([0.2, -0.4]), 8)).toHaveLength(2);
  });

  it('gives zeros for silence and nothing for no samples', () => {
    expect(Array.from(loudnessEnvelope(new Float32Array(4), 2))).toEqual([0, 0]);
    expect(loudnessEnvelope(new Float32Array(0))).toHaveLength(0);
  });

  it('rejects a bucket count that is not a positive whole number', () => {
    expect(() => loudnessEnvelope(new Float32Array(4), 0)).toThrow(/buckets/);
    expect(() => loudnessEnvelope(new Float32Array(4), 1.5)).toThrow(/buckets/);
  });
});
