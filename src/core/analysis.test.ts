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
    const analysis = analyze({ samples, sampleRate }, { onProgress: (p) => seen.push(p) });
    // Four seconds of one chord: a single section covering the whole clip.
    expect(analysis.sections?.map((s) => s.label)).toEqual(['A']);
    expect(analysis.sections?.at(-1)?.end).toBeCloseTo(4, 0);
    expect(seen.map((p) => p.stage)).toEqual([...ANALYSIS_STAGES]);
    expect(seen.at(-1)?.fraction).toBe(1);
    for (let i = 1; i < seen.length; i++)
      expect(seen[i]!.fraction).toBeGreaterThan(seen[i - 1]!.fraction);
  });
});
