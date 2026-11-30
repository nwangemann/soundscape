import { describe, expect, it } from 'vitest';
import { ANALYSIS_STAGES, analyze, type AnalysisProgress } from './analysis.ts';

describe('analyze', () => {
  it('reports progress after each stage, ending at 1', () => {
    const sampleRate = 22050;
    const samples = new Float32Array(sampleRate * 4);
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      samples[i] = Math.sin(2 * Math.PI * 261.63 * t) + Math.sin(2 * Math.PI * 329.63 * t);
    }
    const seen: AnalysisProgress[] = [];
    analyze({ samples, sampleRate }, { onProgress: (p) => seen.push(p) });
    expect(seen.map((p) => p.stage)).toEqual([...ANALYSIS_STAGES]);
    expect(seen.at(-1)?.fraction).toBe(1);
    for (let i = 1; i < seen.length; i++)
      expect(seen[i]!.fraction).toBeGreaterThan(seen[i - 1]!.fraction);
  });
});
