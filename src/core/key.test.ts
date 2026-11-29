import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import { render } from '../testset/synth';
import { analyze } from './analysis';
import type { Chromagram } from './chroma';
import { KEY_PROFILES, keyCorrelations, keyOfIndex, trackKeys } from './key';

/** Chroma of a scale's notes, tonic weighted double. */
const scaleChroma = (tonic: number, steps: readonly number[]) => {
  const chroma = new Float64Array(12);
  for (const step of steps) chroma[(tonic + step) % 12] = step === 0 ? 2 : 1;
  return chroma;
};
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

const constantChromagram = (parts: [Float64Array, number][], hop = 0.1): Chromagram => ({
  frames: parts.flatMap(([chroma, seconds]) =>
    Array.from({ length: Math.round(seconds / hop) }, () => chroma),
  ),
  hop,
  offset: 0,
});

describe('keyCorrelations', () => {
  it('scores a profile against itself as a perfect fit', () => {
    const corr = keyCorrelations(
      KEY_PROFILES.krumhansl.minor.map((_, i, a) => a[(i + 3) % 12] ?? 0),
      KEY_PROFILES.krumhansl,
    );
    // The minor profile rotated so that its tonic sits on pitch class 9 (A).
    const best = corr.indexOf(Math.max(...corr));
    expect(keyOfIndex(best)).toEqual({ tonic: 9, mode: 'minor' });
    expect(corr[best]).toBeCloseTo(1, 12);
  });

  it('returns zeros for silence', () => {
    expect([...keyCorrelations(new Float64Array(12), KEY_PROFILES.krumhansl)]).toEqual(
      Array.from({ length: 24 }, () => 0),
    );
  });
});

describe('trackKeys', () => {
  it('finds one key for a steady scale', () => {
    const keys = trackKeys(constantChromagram([[scaleChroma(2, MAJOR), 30]]));
    expect(keys).toEqual([{ start: 0, end: expect.closeTo(30, 6), tonic: 2, mode: 'major' }]);
  });

  it('follows a modulation and places the change near it', () => {
    const keys = trackKeys(
      constantChromagram([
        [scaleChroma(0, MAJOR), 30],
        [scaleChroma(7, MAJOR), 30],
      ]),
    );
    expect(keys.map((k) => [k.tonic, k.mode])).toEqual([
      [0, 'major'],
      [7, 'major'],
    ]);
    expect(Math.abs((keys[1]?.start ?? 0) - 30)).toBeLessThanOrEqual(3);
  });

  it('ignores a short excursion', () => {
    const keys = trackKeys(
      constantChromagram([
        [scaleChroma(0, MAJOR), 20],
        [scaleChroma(2, MAJOR), 1],
        [scaleChroma(0, MAJOR), 20],
      ]),
    );
    expect(keys).toHaveLength(1);
  });

  it('settles a dorian tonic as minor by its third', () => {
    const chroma = constantChromagram([[scaleChroma(2, DORIAN), 20]]);
    expect(trackKeys(chroma)[0]).toMatchObject({ tonic: 2, mode: 'minor' });
    expect(trackKeys(constantChromagram([[scaleChroma(9, MINOR), 20]]))[0]).toMatchObject({
      tonic: 9,
      mode: 'minor',
    });
  });
});

describe('analyze', () => {
  it('finds A minor in a rendered harmonic-minor progression', () => {
    const piece = PIECES.find((p) => p.id === 'cp-02-a-minor-harmonic');
    if (!piece) throw new Error('missing piece');
    const truth = expandPiece(piece);
    const samples = render(arrange(piece, truth), truth.duration, 22050);
    const keys = analyze({ samples, sampleRate: 22050 }).keys ?? [];
    expect(keys.map((k) => [k.tonic, k.mode])).toEqual([[9, 'minor']]);
  });
});
