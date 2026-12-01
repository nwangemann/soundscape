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
      new Set(['common-practice', 'secondary-dominants', 'pop', 'modal', 'modulation', 'form']),
    );
    expect(new Set(PIECES.map((p) => p.beatsPerBar))).toEqual(new Set([3, 4]));
    expect(PIECES.some((p) => expandPiece(p).keys.length > 1)).toBe(true);
  });

  it('labels the form of the form pieces: contiguous sections, each part coming back', () => {
    const forms = PIECES.filter((p) => p.style === 'form').map(expandPiece);
    expect(forms).toHaveLength(3);
    for (const truth of forms) {
      const sections = truth.sections ?? [];
      expect(sections.length, truth.id).toBeGreaterThanOrEqual(4);
      sections.forEach((s, i) => {
        const next = sections[i + 1];
        if (next) expect(next.start, truth.id).toBeCloseTo(s.end, 9);
      });
      const labels = sections.map((s) => s.label);
      expect(new Set(labels).size, truth.id).toBeLessThan(labels.length);
    }
    expect(PIECES.filter((p) => p.style !== 'form').every((p) => !expandPiece(p).sections)).toBe(
      true,
    );
  });
});
