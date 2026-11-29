import { describe, expect, it } from 'vitest';
import { render } from '../testset/synth';
import { estimateTempo, tempoFromBeats, trackBeats } from './beat';
import { onsetEnvelope } from './onset';

const RATE = 22050;

/** A click track: a short note on every beat, louder on each bar's first beat. */
function clicks(bpm: number, beats: number, start = 0.5) {
  const period = 60 / bpm;
  const notes = Array.from({ length: beats }, (_, i) => ({
    start: start + i * period,
    duration: 0.1,
    midi: 72,
    velocity: i % 4 === 0 ? 1 : 0.7,
  }));
  const times = notes.map((n) => n.start);
  const samples = render({ notes, drums: [] }, start + beats * period + 1, RATE);
  return { audio: { samples, sampleRate: RATE }, times };
}

describe('onsetEnvelope', () => {
  it('peaks at each click', () => {
    const { audio, times } = clicks(100, 8);
    const onsets = onsetEnvelope(audio);
    for (const time of times) {
      const i = Math.round(time / onsets.hop);
      const local = Math.max(...onsets.values.slice(i - 3, i + 4));
      expect(local).toBeGreaterThan(2);
    }
  });

  it('is all zeros for silence', () => {
    const onsets = onsetEnvelope({ samples: new Float32Array(RATE), sampleRate: RATE });
    expect(onsets.values.every((v) => v === 0)).toBe(true);
  });
});

describe('estimateTempo', () => {
  it.each([75, 100, 128])('finds %d BPM in a click track', (bpm) => {
    const { audio } = clicks(bpm, 40);
    const tempo = estimateTempo(onsetEnvelope(audio)) ?? 0;
    expect(Math.abs(tempo - bpm) / bpm).toBeLessThan(0.03);
  });

  it('gives up on silence', () => {
    expect(
      estimateTempo(onsetEnvelope({ samples: new Float32Array(RATE * 5), sampleRate: RATE })),
    ).toBeUndefined();
  });
});

describe('trackBeats', () => {
  it('lands within 30 ms of every click and nowhere in the silence', () => {
    const { audio, times } = clicks(110, 32);
    const onsets = onsetEnvelope(audio);
    const beats = trackBeats(onsets, 110);
    expect(beats).toHaveLength(times.length);
    beats.forEach((beat, i) => expect(Math.abs(beat - (times[i] ?? 0))).toBeLessThan(0.03));
  });
});

describe('tempoFromBeats', () => {
  it('fits the beat period by least squares', () => {
    expect(tempoFromBeats([1, 1.5, 2, 2.5, 3])).toBeCloseTo(120, 9);
    expect(tempoFromBeats([0, 0.51, 0.99, 1.5, 2.01, 2.49])).toBeCloseTo(120, 0);
  });

  it('needs at least four beats', () => {
    expect(tempoFromBeats([0, 0.5, 1])).toBeUndefined();
  });
});
