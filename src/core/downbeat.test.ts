import { describe, expect, it } from 'vitest';
import type { ChordEstimate } from './analysis';
import type { Chord } from './chord';
import type { Chromagram } from './chroma';
import { chordStarts, chromaChange, DOWNBEAT_DEFAULTS, findDownbeats } from './downbeat';

const HOP = 0.05;
const BEAT = 0.5;

const C: Chord = { root: 0, quality: 'maj' };
const F: Chord = { root: 5, quality: 'maj' };
const G: Chord = { root: 7, quality: 'maj' };
const AM: Chord = { root: 9, quality: 'min' };
const FS: Chord = { root: 6, quality: 'maj' };
const PCS = new Map<Chord, number[]>([
  [C, [0, 4, 7]],
  [F, [5, 9, 0]],
  [G, [7, 11, 2]],
  [AM, [9, 0, 4]],
  [FS, [6, 10, 1]],
]);

/**
 * A piece on a steady beat: `lead` beats of G, then `chords` cycled, each held `span` beats, for
 * `total` beats. Returns the chromagram, the beat times and the chords as the tracker would give
 * them (one estimate per change, starting on its beat).
 */
function piece(total: number, span: number, lead = 0, chords = [C, F, G, AM]) {
  const perBeat = Array.from({ length: total }, (_, i) =>
    i < lead ? G : (chords[Math.floor((i - lead) / span) % chords.length] ?? C),
  );
  const beats = perBeat.map((_, i) => i * BEAT);
  const framesPerBeat = Math.round(BEAT / HOP);
  const frames = perBeat.flatMap((chord) =>
    Array.from({ length: framesPerBeat }, () => {
      const frame = new Float64Array(12).fill(0.05);
      for (const pc of PCS.get(chord) ?? []) frame[pc] = 1;
      return frame;
    }),
  );
  const chroma: Chromagram = { frames, hop: HOP, offset: HOP / 2 };
  const estimates: ChordEstimate[] = [];
  perBeat.forEach((chord, i) => {
    const last = estimates.at(-1);
    if (last && last.chord === chord) {
      estimates[estimates.length - 1] = { ...last, end: (i + 1) * BEAT };
    } else estimates.push({ start: i * BEAT, end: (i + 1) * BEAT, chord });
  });
  return { chroma, beats, chords: estimates };
}

const phaseOf = (beats: readonly number[], downbeats: readonly number[], meter: number) =>
  beats.indexOf(downbeats[0] ?? NaN) % meter;

describe('findDownbeats', () => {
  it('finds 4/4 bars that start on the first beat', () => {
    const { chroma, beats, chords } = piece(32, 4);
    const bars = findDownbeats(chroma, beats, chords);
    expect(bars?.beatsPerBar).toBe(4);
    expect(bars?.downbeats).toEqual(beats.filter((_, i) => i % 4 === 0));
    expect(bars?.confidence).toBeGreaterThan(0.5);
  });

  it('skips two pickup beats', () => {
    const { chroma, beats, chords } = piece(34, 4, 2);
    const bars = findDownbeats(chroma, beats, chords);
    expect(bars?.beatsPerBar).toBe(4);
    expect(phaseOf(beats, bars?.downbeats ?? [], 4)).toBe(2);
    expect(bars?.downbeats[0]).toBe(beats[2]);
  });

  it('reads 3/4 when a chord fills each bar of three', () => {
    const { chroma, beats, chords } = piece(36, 3);
    const bars = findDownbeats(chroma, beats, chords);
    expect(bars?.beatsPerBar).toBe(3);
    expect(phaseOf(beats, bars?.downbeats ?? [], 3)).toBe(0);
  });

  it('keeps 4/4 but is unsure between beats 1 and 3 with two chords a bar', () => {
    // Two chords with no note in common, so every change is the same size.
    const { chroma, beats, chords } = piece(32, 2, 0, [C, FS]);
    const bars = findDownbeats(chroma, beats, chords);
    expect(bars?.beatsPerBar).toBe(4);
    expect([0, 2]).toContain(phaseOf(beats, bars?.downbeats ?? [], 4));
    expect(bars?.confidence).toBeLessThan(0.25);
  });

  it('gives up under 8 beats', () => {
    const { chroma, beats, chords } = piece(7, 4);
    expect(findDownbeats(chroma, beats, chords)).toBeUndefined();
  });

  it('defaults to a bias of 4 toward 4/4 over a span of 2 beats', () => {
    expect(DOWNBEAT_DEFAULTS).toEqual({ meterBias: 4, changeSpan: 2 });
  });
});

describe('chromaChange', () => {
  it('is 0 on the first beat and peaks where the chord changes', () => {
    const { chroma, beats } = piece(8, 4);
    const change = chromaChange(chroma, beats);
    expect(change[0]).toBe(0);
    const peak = change.indexOf(Math.max(...change));
    expect(peak).toBe(4);
    expect(change[2]).toBeCloseTo(0, 6);
  });
});

describe('chordStarts', () => {
  it('marks beats where a chord starts and ignores "no chord"', () => {
    const chords: ChordEstimate[] = [
      { start: 0, end: 1, chord: null },
      { start: 1, end: 2, chord: C },
    ];
    expect(chordStarts([0, 0.5, 1, 1.5], chords)).toEqual([0, 0, 1, 0]);
  });
});
