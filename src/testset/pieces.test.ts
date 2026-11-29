import { describe, expect, it } from 'vitest';
import { PIECES } from './pieces';
import { expandPiece } from './score';

describe('PIECES', () => {
  it('has unique ids', () => {
    const ids = PIECES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('expands every piece into contiguous chords inside the audio', () => {
    for (const piece of PIECES) {
      const truth = expandPiece(piece);
      truth.chords.forEach((chord, i) => {
        expect(chord.end, piece.id).toBeGreaterThan(chord.start);
        const next = truth.chords[i + 1];
        if (next) expect(next.start, piece.id).toBeCloseTo(chord.end, 9);
      });
      expect(truth.chords.at(-1)?.end ?? Infinity, piece.id).toBeLessThan(truth.duration);
      expect(truth.duration, piece.id).toBeLessThan(90);
    }
  });

  it('covers every style, both metres and at least one modulation', () => {
    expect(new Set(PIECES.map((p) => p.style))).toEqual(
      new Set(['common-practice', 'secondary-dominants', 'pop', 'modal', 'modulation']),
    );
    expect(new Set(PIECES.map((p) => p.beatsPerBar))).toEqual(new Set([3, 4]));
    expect(PIECES.some((p) => expandPiece(p).keys.length > 1)).toBe(true);
  });
});
