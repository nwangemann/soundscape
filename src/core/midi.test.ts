import * as tonejsMidi from '@tonejs/midi';
import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { midiFromArrangement } from '../testset/midi';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import { chordStrikes, chordsToMidi, chordVoicing, readMidi } from './midi';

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
    expect(score.downbeats).toBeUndefined();
    expect(score.beatsPerBar).toBeUndefined();
  });

  it('reads bars from a written time signature', () => {
    const bytes = midiFromArrangement({ notes: notes([[0, 3, 60]]), drums: [] }, 60, 0, 3);
    const score = readMidi(bytes);
    expect(score.beats.map((b) => Number(b.toFixed(3)))).toEqual([0, 1, 2, 3]);
    expect(score.downbeats?.map((b) => Number(b.toFixed(3)))).toEqual([0, 3]);
    expect(score.beatsPerBar).toBe(3);
  });

  it('counts dotted beats in 6/8 and restarts bars at a change of signature', () => {
    const { Midi } = (
      'Midi' in tonejsMidi ? tonejsMidi : (tonejsMidi as { default: typeof tonejsMidi }).default
    ) as typeof tonejsMidi;
    const midi = new Midi();
    const ppq = midi.header.ppq;
    midi.header.setTempo(60);
    // Two bars of 6/8 (three quarters each), then one of 2/4.
    midi.header.timeSignatures.push({ ticks: 0, timeSignature: [6, 8] });
    midi.header.timeSignatures.push({ ticks: 6 * ppq, timeSignature: [2, 4] });
    midi.header.update();
    midi.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 8 * ppq });
    const score = readMidi(midi.toArray());
    expect(score.beats.map((b) => Number(b.toFixed(3)))).toEqual([0, 1.5, 3, 4.5, 6, 7, 8]);
    expect(score.downbeats?.map((b) => Number(b.toFixed(3)))).toEqual([0, 3, 6, 8]);
    expect(score.beatsPerBar).toBe(2);
    // Two bars of 6/8 against one of 2/4: the most common bar is compound.
    expect(score.compound).toBe(true);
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

describe('chordsToMidi', () => {
  it('voices a chord in root position over its bass', () => {
    expect(chordVoicing({ root: 0, quality: 'maj' })).toEqual([36, 60, 64, 67]);
    expect(chordVoicing({ root: 9, quality: 'min7' })).toEqual([45, 57, 60, 64, 67]);
  });

  it('strikes each chord on its beats and leaves no-chord silent', () => {
    const bytes = chordsToMidi(
      [
        { start: 0.25, end: 1, chord: { root: 7, quality: 'maj' } },
        { start: 1, end: 2, chord: null },
        { start: 2, end: 3, chord: { root: 0, quality: 'maj' } },
      ],
      [0.5, 1, 1.5, 2, 2.5],
      120,
    );
    const score = readMidi(bytes);
    const starts = [...new Set(score.notes.map((n) => Number(n.start.toFixed(3))))];
    // G from 0.25 (the chord start, before its first beat) and on 0.5; C on 2 and 2.5.
    expect(starts).toEqual([0.25, 0.5, 2, 2.5]);
    expect(score.notes.filter((n) => n.start < 1).map((n) => n.pitch % 12)).toEqual(
      expect.arrayContaining([7, 11, 2]),
    );
    expect(score.notes.every((n) => n.end <= 3 + 1e-3)).toBe(true);
  });
});

/** `n` copies of a time span, one per voice of a strike. */
const times = (n: number, start: number, end: number) =>
  Array.from({ length: n }, () => [start, end]);

describe('chordStrikes', () => {
  const G = { root: 7, quality: 'maj' } as const;

  it('strikes a chord on each beat it holds, to the next beat or its end', () => {
    const struck = chordStrikes([{ start: 0, end: 1.2, chord: G }], [0, 0.5, 1, 1.5]);
    expect(struck.map((n) => [n.start, n.end])).toEqual([
      ...times(4, 0, 0.5),
      ...times(4, 0.5, 1),
      ...times(4, 1, 1.2),
    ]);
    expect(struck.slice(0, 4).map((n) => n.pitch)).toEqual([43, 55, 59, 62]);
    expect(struck.slice(0, 4).map((n) => n.velocity)).toEqual([0.8, 0.7, 0.7, 0.7]);
  });

  it('strikes a chord that starts between beats at its start', () => {
    const struck = chordStrikes([{ start: 0.25, end: 1, chord: G }], [0, 0.5]);
    expect([...new Set(struck.map((n) => n.start))]).toEqual([0.25, 0.5]);
  });

  it('holds a chord whole without beats, and leaves "no chord" silent', () => {
    const struck = chordStrikes([
      { start: 0, end: 2, chord: G },
      { start: 2, end: 3, chord: null },
    ]);
    expect(struck.map((n) => [n.start, n.end])).toEqual(times(4, 0, 2));
  });
});
