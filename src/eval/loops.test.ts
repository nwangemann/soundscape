import { describe, expect, it } from 'vitest';
import type { GroundTruth } from '../testset/score';
import { degrade, DEGRADATIONS, rms } from './degrade';
import { cutLoop, loopStarts } from './loops';

const RATE = 1000;
const truth: GroundTruth = {
  id: 'piece',
  title: 'piece',
  style: 'rock',
  bpm: 120,
  beatsPerBar: 4,
  beatAudible: true,
  duration: 16,
  beats: Array.from({ length: 32 }, (_, i) => i / 2),
  downbeats: Array.from({ length: 8 }, (_, i) => 2 * i),
  keys: [{ start: 0, end: 16, name: 'C major', tonic: 0, mode: 'major' }],
  chords: [
    { start: 0, end: 6, label: 'C:maj', root: 0, quality: 'maj', numeral: 'I', key: 'C major' },
    { start: 6, end: 16, label: 'G:maj', root: 7, quality: 'maj', numeral: 'V', key: 'C major' },
  ],
};
const audio = { samples: Float32Array.from({ length: 16 * RATE }, (_, i) => i), sampleRate: RATE };

describe('loopStarts', () => {
  it('spreads loops over the piece without overlap', () => {
    expect(loopStarts(truth, 2, 2)).toEqual([0, 2]);
    expect(loopStarts(truth, 4, 2)).toEqual([0]);
    expect(loopStarts(truth, 8, 2)).toEqual([]);
  });
});

describe('cutLoop', () => {
  it('cuts whole bars and times the truth from the cut', () => {
    const clip = cutLoop(audio, truth, 2, 2);
    expect(clip?.audio.samples).toHaveLength(4 * RATE);
    expect(clip?.audio.samples[0]).toBe(4 * RATE);
    expect(clip?.truth.duration).toBe(4);
    expect(clip?.truth.downbeats).toEqual([0, 2]);
    expect(clip?.truth.beats).toHaveLength(8);
    expect(clip?.truth.chords.map((c) => [c.label, c.start, c.end])).toEqual([
      ['C:maj', 0, 2],
      ['G:maj', 2, 4],
    ]);
    expect(clip?.truth.keys[0]).toMatchObject({ start: 0, end: 4 });
  });

  it('moves the cut points with the taps', () => {
    const clip = cutLoop(audio, truth, 2, 2, { startShift: 0.05, endShift: -0.02 });
    expect(clip?.truth.duration).toBeCloseTo(3.93, 6);
    expect(clip?.truth.downbeats[0]).toBeCloseTo(-0.05, 6);
  });

  it('refuses bars beyond the recording', () => {
    expect(cutLoop(audio, truth, 6, 2)).toBeUndefined();
  });
});

describe('degrade', () => {
  const tone = {
    samples: Float32Array.from({ length: 8000 }, (_, i) =>
      Math.sin((2 * Math.PI * 440 * i) / 8000),
    ),
    sampleRate: 8000,
  };

  it('is repeatable for a seed and differs between seeds', () => {
    const a = degrade(tone, DEGRADATIONS.phone, 3);
    expect(degrade(tone, DEGRADATIONS.phone, 3).samples).toEqual(a.samples);
    expect(degrade(tone, DEGRADATIONS.phone, 4).samples).not.toEqual(a.samples);
  });

  it('adds noise at the stated level', () => {
    const quiet = degrade(tone, { ...DEGRADATIONS.noisy, snrDb: 200 });
    const noisy = degrade(tone, DEGRADATIONS.noisy);
    const noise = noisy.samples.map((v, i) => v - (quiet.samples[i] ?? 0));
    expect(20 * Math.log10(rms(quiet.samples) / rms(noise))).toBeCloseTo(10, 1);
  });

  it('removes hum below the high-pass corner', () => {
    const hum = {
      samples: Float32Array.from({ length: 8000 }, (_, i) =>
        Math.sin((2 * Math.PI * 30 * i) / 8000),
      ),
      sampleRate: 8000,
    };
    const out = degrade(hum, { highPassHz: 150, reverbMix: 0, reverbSeconds: 0.4, snrDb: 200 });
    expect(rms(out.samples.subarray(4000))).toBeLessThan(0.1 * rms(hum.samples));
  });
});
