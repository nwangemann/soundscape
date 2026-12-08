import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { expandPiece, type Piece } from '../testset/score';
import { render } from '../testset/synth';
import { correctCompoundBeat } from './compound';
import { onsetEnvelope } from './onset';

const RATE = 22050;

function piece(bpm: number, subdivision: 2 | 3): Piece {
  return {
    id: 'test',
    title: 'test',
    style: 'pop',
    bpm,
    beatsPerBar: 4,
    subdivision,
    texture: 'arpeggio',
    drums: true,
    sections: [{ key: 'E major', chords: 'I vi IV V', repeat: 2 }],
  };
}

function play(p: Piece) {
  const truth = expandPiece(p);
  const samples = render(arrange(p, truth), truth.duration, RATE);
  return { onsets: onsetEnvelope({ samples, sampleRate: RATE }), truth };
}

/** Beats every `step` seconds over the truth's span, from its first beat. */
function steady(truth: { beats: readonly number[] }, step: number) {
  const first = truth.beats[0] ?? 0;
  const last = truth.beats.at(-1) ?? 0;
  return Array.from({ length: Math.floor((last - first) / step) + 1 }, (_, i) => first + i * step);
}

const nearest = (times: readonly number[], t: number) =>
  Math.min(...times.map((u) => Math.abs(u - t)));

describe('correctCompoundBeat', () => {
  it('joins beats tracked at two triplet eighths back into the dotted beat of 12/8', () => {
    const { onsets, truth } = play(piece(84, 3));
    const beat = 60 / 84;
    // The comb's reading: a beat every two of the three eighths, starting one eighth late.
    const tracked = steady(truth, (2 * beat) / 3).map((t) => t + beat / 3);
    const result = correctCompoundBeat(onsets, tracked);
    expect(result.compound).toBe(true);
    expect(result.evidence).toBeGreaterThan(3);
    const inside = result.beats.filter((t) => t < (truth.beats.at(-1) ?? 0));
    expect(inside.length).toBeGreaterThan(20);
    for (const t of inside) expect(nearest(truth.beats, t)).toBeLessThan(0.03);
  });

  it('leaves the beats of straight eighths alone', () => {
    const { onsets, truth } = play(piece(120, 2));
    const result = correctCompoundBeat(onsets, truth.beats);
    expect(result.compound).toBe(false);
    expect(result.beats).toEqual(truth.beats);
  });

  it('scores a long song as if it were `maxPoints` half-beats long', () => {
    const { onsets, truth } = play(piece(84, 3));
    const tracked = steady(truth, (2 * 60) / 84 / 3);
    const full = correctCompoundBeat(onsets, tracked, { maxPoints: 1e9 }).evidence;
    const capped = correctCompoundBeat(onsets, tracked, { maxPoints: 24 }).evidence;
    const points = 2 * tracked.length - 1;
    expect(capped).toBeCloseTo(full * Math.sqrt(24 / points), 9);
  });

  it('leaves too few beats alone', () => {
    const { onsets } = play(piece(84, 3));
    expect(correctCompoundBeat(onsets, [1, 1.5, 2])).toEqual({
      beats: [1, 1.5, 2],
      compound: false,
      tested: false,
      evidence: 0,
    });
  });
});
