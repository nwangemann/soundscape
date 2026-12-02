import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { midiFromArrangement } from '../testset/midi';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import { readMidi } from './midi';

const notes = (list: [number, number, number][], velocity = 1) =>
  list.map(([start, duration, midi]) => ({ start, duration, midi, velocity }));

describe('readMidi', () => {
  it('reads pitched notes in seconds, leaves out drums and finds quarter-note beats', () => {
    const bytes = midiFromArrangement(
      {
        notes: notes([
          [0, 1, 60],
          [1, 1, 64],
        ]),
        drums: [{ time: 0, kind: 'kick', velocity: 1 }],
      },
      120,
    );
    const score = readMidi(bytes);
    expect(score.notes.map((n) => n.pitch)).toEqual([60, 64]);
    expect(score.notes[1]?.start).toBeCloseTo(1, 3);
    expect(score.notes[1]?.end).toBeCloseTo(2, 3);
    expect(score.duration).toBeCloseTo(2, 3);
    expect(score.beats.map((b) => Number(b.toFixed(3)))).toEqual([0, 0.5, 1, 1.5, 2]);
  });

  it('moves the music to start on the first beat', () => {
    const bytes = midiFromArrangement({ notes: notes([[0.5, 1, 60]]), drums: [] }, 60, 0.5);
    expect(readMidi(bytes).notes[0]?.start).toBeCloseTo(0, 3);
  });

  it('refuses bytes that are not MIDI, and a file with no pitched notes', () => {
    expect(() => readMidi(new TextEncoder().encode('not a midi file'))).toThrow(RangeError);
    const drumsOnly = midiFromArrangement(
      { notes: [], drums: [{ time: 0, kind: 'snare', velocity: 1 }] },
      100,
    );
    expect(() => readMidi(drumsOnly)).toThrow('no pitched notes');
  });

  it('reads a rendered test piece with its chords', () => {
    const piece = PIECES.find((p) => p.id === 'cp-01-c-major-cadences');
    if (!piece) throw new Error('missing piece');
    const truth = expandPiece(piece);
    const score = readMidi(midiFromArrangement(arrange(piece, truth), piece.bpm));
    expect(score.notes.length).toBeGreaterThan(30);
    expect(score.beats.length).toBeGreaterThanOrEqual(truth.beats.length);
  });
});
