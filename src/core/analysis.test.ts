import { describe, expect, it } from 'vitest';
import { ANALYSIS_STAGES, analyze, analyzeScore, type AnalysisProgress } from './analysis.ts';
import type { NoteEvent, Score } from './notes.ts';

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

describe('analyzeScore', () => {
  // Sixteen beats at 120 BPM, one triad per bar of four: C, F, G, C.
  const triads = [
    [60, 64, 67],
    [65, 69, 72],
    [67, 71, 74],
    [60, 64, 67],
  ];
  const notes: NoteEvent[] = triads.flatMap((pitches, bar) =>
    pitches.map((pitch) => ({ start: bar * 2, end: bar * 2 + 2, pitch, velocity: 0.8 })),
  );
  const beats = Array.from({ length: 16 }, (_, i) => i * 0.5);
  const score: Score = { notes, beats, duration: 8 };

  it("uses the file's bars with full confidence", () => {
    const analysis = analyzeScore({ ...score, downbeats: [0.5, 2.5], beatsPerBar: 3 });
    expect(analysis.downbeats).toEqual([0.5, 2.5]);
    expect(analysis.beatsPerBar).toBe(3);
    expect(analysis.barConfidence).toBe(1);
  });

  it('finds bars from the notes when the file gives none', () => {
    const analysis = analyzeScore(score);
    expect(analysis.beatsPerBar).toBe(4);
    expect(analysis.downbeats).toEqual([0, 2, 4, 6]);
    expect(analysis.barConfidence).toBeGreaterThan(0);
  });
});
