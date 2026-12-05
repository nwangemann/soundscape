import { describe, expect, it } from 'vitest';
import { render } from '../testset/synth';
import { correctBeatPhase, groupLead, halfBeatGrid, onBeatLead, shiftHalfBeat } from './phase';

const RATE = 22050;
const PERIOD = 0.5;
const START = 0.5;
const BEATS = 32;

/**
 * Block chords (bass + triad) changing every two beats, struck on every beat and again, louder,
 * on every "and", so the strongest onsets fall between the beats.
 */
function offbeatStrum() {
  const roots = [48, 53, 55, 45]; // C F G Am
  const notes = [];
  for (let beat = 0; beat < BEATS; beat++) {
    const root = roots[Math.floor(beat / 2) % roots.length] ?? 48;
    const third = root === 45 ? 3 : 4;
    for (const [offset, velocity] of [
      [0, 0.4],
      [PERIOD / 2, 1],
    ] as const) {
      const start = START + beat * PERIOD + offset;
      // The bass sounds only from the beat, so it changes with the chord.
      if (offset === 0) notes.push({ start, duration: PERIOD, midi: root - 12, velocity });
      for (const interval of [12, 12 + third, 19])
        notes.push({ start, duration: PERIOD / 2, midi: root + interval, velocity });
    }
  }
  const beats = Array.from({ length: BEATS }, (_, i) => START + i * PERIOD);
  const samples = render({ notes, drums: [] }, START + BEATS * PERIOD + 1, RATE);
  return { audio: { samples, sampleRate: RATE }, beats };
}

describe('halfBeatGrid', () => {
  it('puts the midpoints between the beats', () => {
    expect(halfBeatGrid([1, 2, 4])).toEqual([1, 1.5, 2, 3, 4]);
  });
});

describe('shiftHalfBeat', () => {
  it('moves the beats half a period, adding one at each end inside the audio', () => {
    expect(shiftHalfBeat([1, 2, 3], 10)).toEqual([0.5, 1.5, 2.5, 3.5]);
  });

  it('drops a shifted beat outside the audio', () => {
    const shifted = shiftHalfBeat([0.2, 1.2, 2.2], 2.5);
    expect(shifted).toHaveLength(2);
    expect(shifted[0]).toBeCloseTo(0.7);
    expect(shifted[1]).toBeCloseTo(1.7);
  });
});

describe('onBeatLead', () => {
  it('is positive when the even points are higher, negative when the odd ones are', () => {
    const series = Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 1 : 0));
    expect(onBeatLead(series)).toBeGreaterThan(2);
    expect(onBeatLead(series.map((v) => 1 - v))).toBeLessThan(-2);
  });

  it('is 0 for a constant series', () => {
    expect(onBeatLead([3, 3, 3, 3])).toBe(0);
  });
});

describe('groupLead', () => {
  it('scores the picked points against the rest', () => {
    const series = Array.from({ length: 30 }, (_, i) => (i % 3 === 1 ? 1 : 0));
    expect(groupLead(series, (i) => i % 3 === 1)).toBeGreaterThan(3);
    expect(groupLead(series, (i) => i % 3 === 0)).toBeLessThan(0);
  });

  it('is 0 when one side is empty', () => {
    expect(groupLead([1, 2, 3], () => true)).toBe(0);
  });
});

describe('correctBeatPhase', () => {
  it('keeps beats that sit where the chords change', () => {
    const { audio, beats } = offbeatStrum();
    const result = correctBeatPhase(audio, beats);
    expect(result.shifted).toBe(false);
    expect(result.evidence).toBeGreaterThan(0);
    expect(result.beats).toEqual(beats);
  });

  it('moves beats locked to the "and" back onto the chord changes', () => {
    const { audio, beats } = offbeatStrum();
    const offbeats = beats.map((b) => b + PERIOD / 2);
    const result = correctBeatPhase(audio, offbeats);
    expect(result.shifted).toBe(true);
    expect(result.evidence).toBeLessThan(0);
    for (const beat of beats) {
      const nearest = Math.min(...result.beats.map((b) => Math.abs(b - beat)));
      expect(nearest).toBeLessThan(1e-9);
    }
  });

  it('leaves too few beats alone', () => {
    const { audio, beats } = offbeatStrum();
    expect(correctBeatPhase(audio, beats.slice(0, 4)).shifted).toBe(false);
  });
});
