import { describe, expect, it } from 'vitest';
import { analyzeLoop, analyzeLoopFeatures, loopFeatures } from './loop';
import { chordName } from './spelling';

const RATE = 12000;
const BPM = 120;

/** Bars of 4 beats, one triad per bar, struck on every beat with a decaying tone per note. */
function strummed(roots: readonly number[], minor: readonly boolean[] = []): Float32Array {
  const beat = Math.round((60 / BPM) * RATE);
  const samples = new Float32Array(roots.length * 4 * beat);
  roots.forEach((root, bar) => {
    const notes = [48 + root, 60 + root + (minor[bar] ? 3 : 4), 60 + root + 7];
    for (let b = 0; b < 4; b++) {
      const start = (bar * 4 + b) * beat;
      for (let i = 0; i < beat; i++) {
        const t = i / RATE;
        let v = 0;
        for (const midi of notes) v += Math.sin(2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * t);
        samples[start + i] = (v / 3) * Math.exp(-4 * t);
      }
    }
  });
  return samples;
}

describe('analyzeLoop', () => {
  // C – G – Am – F, a bar each: 8 seconds at 120 BPM.
  const audio = { samples: strummed([0, 7, 9, 5], [false, false, true, false]), sampleRate: RATE };
  const analysis = analyzeLoop(audio);

  it('reads the tempo from the length of the loop', () => {
    expect(analysis.tempo).toBeCloseTo(BPM, 6);
    expect(analysis.tempoCandidates[0]).toMatchObject({ beats: 16, bars: 4, beatsPerBar: 4 });
    expect(analysis.tempoCandidates.map((c) => c.beats)).toContain(8);
  });

  it('puts the beats on an even grid from zero and a bar every four', () => {
    expect(analysis.beats).toHaveLength(16);
    expect(analysis.beats?.[1]).toBeCloseTo(0.5, 6);
    expect(analysis.downbeats).toEqual([0, 2, 4, 6]);
    expect(analysis.beatsPerBar).toBe(4);
  });

  it('names the chords bar by bar, covering the whole loop', () => {
    const chords = analysis.chords ?? [];
    expect(chords.map((c) => [c.chord?.root, c.chord?.quality])).toEqual([
      [0, 'maj'],
      [7, 'maj'],
      [9, 'min'],
      [5, 'maj'],
    ]);
    expect(chords[0]?.start).toBe(0);
    expect(chords.at(-1)?.end).toBeCloseTo(8, 6);
    chords.slice(1).forEach((c, i) => expect(c.start).toBeCloseTo(2 * (i + 1), 6));
  });

  it('gives one key for the loop, with numerals in it', () => {
    expect(analysis.keys).toHaveLength(1);
    expect(analysis.keys?.[0]).toMatchObject({ start: 0, end: 8, tonic: 0, mode: 'major' });
    expect(analysis.numerals?.map((n) => n.numeral)).toEqual(['I', 'V', 'vi', 'IV']);
  });

  it('takes the beat count from the player when given', () => {
    const halved = analyzeLoop(audio, { beats: 8 });
    expect(halved.tempo).toBeCloseTo(60, 6);
    expect(halved.beats).toHaveLength(8);
    expect(halved.downbeats).toEqual([0, 4]);
    expect(halved.tempoCandidates).toEqual([]);
  });

  it('reads a chord that crosses the seam as one chord at both ends', () => {
    // The loop starts halfway through the F bar: F for two beats, C, G, Am, then F again.
    const beat = Math.round((60 / BPM) * RATE);
    const turned = new Float32Array(audio.samples.length);
    turned.set(audio.samples.subarray(14 * beat));
    turned.set(audio.samples.subarray(0, 14 * beat), 2 * beat);
    const chords = analyzeLoop({ samples: turned, sampleRate: RATE }, { beats: 16 }).chords ?? [];
    expect(chords[0]?.chord?.root).toBe(5);
    expect(chords.at(-1)?.chord?.root).toBe(5);
  });

  it('gives the same result from features computed apart', () => {
    const features = loopFeatures(audio);
    expect(features.length).toBe(8);
    expect(analyzeLoopFeatures(features)).toEqual(analysis);
    // Plain arrays, as a host passing features in from outside would hold them.
    const plain = JSON.parse(
      JSON.stringify({
        length: features.length,
        chroma: { ...features.chroma, frames: features.chroma.frames.map((f) => [...f]) },
        onsets: { ...features.onsets, values: [...features.onsets.values] },
      }),
    );
    expect(analyzeLoopFeatures(plain)).toEqual(analysis);
  });

  it('reads three bars of 4 as three bars, not four bars of 3', () => {
    // C – G – Am, a bar each: 6 seconds at 120 BPM.
    const three = analyzeLoop({
      samples: strummed([0, 7, 9], [false, false, true]),
      sampleRate: RATE,
    });
    expect(three.tempo).toBeCloseTo(BPM, 6);
    expect(three.tempoCandidates[0]).toMatchObject({ beats: 12, bars: 3, beatsPerBar: 4 });
    expect(three.downbeats).toEqual([0, 2, 4]);
    // The key is not checked: three bars that never return to C rarely settle it (G major here).
    expect(three.chords?.map((c) => chordName(c.chord))).toEqual(['C', 'G', 'Am']);
  });

  it('returns nothing for empty audio', () => {
    expect(analyzeLoop({ samples: new Float32Array(0), sampleRate: RATE })).toEqual({
      tempoCandidates: [],
    });
  });
});
