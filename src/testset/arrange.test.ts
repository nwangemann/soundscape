import { describe, expect, it } from 'vitest';
import { chordPitchClasses } from '../core/chord';
import { pitchClass } from '../core/pitch';
import { PIECES } from './pieces';
import { arrange, bassNote, voiceChord } from './arrange';
import { expandPiece } from './score';

describe('voiceChord', () => {
  it('builds a close voicing from G3 upward', () => {
    expect(voiceChord([0, 4, 7])).toEqual([60, 64, 67]);
  });

  it('picks the inversion nearest the previous chord', () => {
    const c = voiceChord([0, 4, 7]);
    const f = voiceChord([5, 9, 0], c);
    expect(f.map(pitchClass).sort((a, b) => a - b)).toEqual([0, 5, 9]);
    expect(Math.max(...f.map((n, i) => Math.abs(n - (c[i] ?? n))))).toBeLessThanOrEqual(5);
  });
});

describe('bassNote', () => {
  it('puts the root in C2–B2', () => {
    expect(bassNote(0)).toBe(36);
    expect(bassNote(11)).toBe(47);
  });
});

describe('arrange', () => {
  it('only plays notes of the sounding chord, for every piece and texture', () => {
    for (const piece of PIECES) {
      const truth = expandPiece(piece);
      const { notes, drums } = arrange(piece, truth);
      expect(drums.length > 0, piece.id).toBe(piece.drums);
      for (const note of notes) {
        const chord = truth.chords.find((c) => note.start >= c.start - 1e-9 && note.start < c.end);
        expect(chord, piece.id).toBeDefined();
        if (chord) expect(chordPitchClasses(chord), piece.id).toContain(pitchClass(note.midi));
        expect(note.start + note.duration, piece.id).toBeLessThanOrEqual((chord?.end ?? 0) + 1e-9);
      }
    }
  });
});
