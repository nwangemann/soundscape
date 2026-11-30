import { describe, expect, it } from 'vitest';
import { mixToMono } from './mono.ts';

describe('mixToMono', () => {
  it('returns a single channel unchanged', () => {
    const channel = new Float32Array([0.1, -0.2, 0.3]);
    expect(mixToMono([channel])).toBe(channel);
  });

  it('averages two channels', () => {
    const left = new Float32Array([1, 0.5, -1, 0]);
    const right = new Float32Array([1, -0.5, 0, 0.25]);
    expect(Array.from(mixToMono([left, right]))).toEqual([1, 0, -0.5, 0.125]);
  });

  it('averages more than two channels', () => {
    const mono = mixToMono([
      new Float32Array([3, 0]),
      new Float32Array([0, 3]),
      new Float32Array([0, 0]),
    ]);
    expect(Array.from(mono)).toEqual([1, 1]);
  });

  it('does not change its input', () => {
    const left = new Float32Array([1, 1]);
    mixToMono([left, new Float32Array([0, 0])]);
    expect(Array.from(left)).toEqual([1, 1]);
  });

  it('cancels channels in opposite phase', () => {
    const left = new Float32Array([0.5, -0.25]);
    const right = new Float32Array([-0.5, 0.25]);
    expect(Array.from(mixToMono([left, right]))).toEqual([0, 0]);
  });

  it('rejects no channels and channels of different lengths', () => {
    expect(() => mixToMono([])).toThrow();
    expect(() => mixToMono([new Float32Array(2), new Float32Array(3)])).toThrow(/differ/);
  });
});
