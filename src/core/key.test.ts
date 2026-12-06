import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import { render } from '../testset/synth';
import { analyze } from './analysis';
import type { Chromagram } from './chroma';
import type { ChordEstimate, KeyEstimate } from './analysis';
import type { Chord } from './chord';
import {
  KEY_PROFILES,
  keyCorrelations,
  keyOfIndex,
  neighbourKeys,
  refineKeysWithChords,
  trackKeys,
} from './key';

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

/** Chords two seconds each, back to back. */
const timeline = (chords: Chord[], from = 0): ChordEstimate[] =>
  chords.map((chord, i) => ({ start: from + 2 * i, end: from + 2 * i + 2, chord }));
const C = { root: 0, quality: 'maj' } as const;
const Dm = { root: 2, quality: 'min' } as const;
const E7 = { root: 4, quality: '7' } as const;
const F = { root: 5, quality: 'maj' } as const;
const G7 = { root: 7, quality: '7' } as const;
const Am = { root: 9, quality: 'min' } as const;
/** Equal energy in every pitch class: the profile has no say. */
const flat = constantChromagram([[new Float64Array(12).fill(1), 40]]);
const segment = (tonic: number, mode: 'major' | 'minor', start = 0, end = 16): KeyEstimate => ({
  start,
  end,
  tonic,
  mode,
});

describe('neighbourKeys', () => {
  it('lists the key, its relative, the keys a fifth either way and the parallel', () => {
    expect(neighbourKeys({ tonic: 0, tonality: 'major' })).toEqual([
      { tonic: 0, tonality: 'major' },
      { tonic: 9, tonality: 'minor' },
      { tonic: 7, tonality: 'major' },
      { tonic: 5, tonality: 'major' },
      { tonic: 0, tonality: 'minor' },
    ]);
  });
});

/** The confidence of each refined key segment. */
const confidence = (chords: ChordEstimate[], keys = [segment(0, 'major')]) =>
  refineKeysWithChords(keys, flat, chords).map((k) => k.confidence);

describe('refineKeysWithChords', () => {
  it('moves a fifth-above reading back to the tonic of a ii–V–I loop', () => {
    const chords = timeline([Dm, G7, C, C, Dm, G7, C, C]);
    expect(refineKeysWithChords([segment(7, 'major')], flat, chords)).toMatchObject([
      segment(0, 'major'),
    ]);
  });

  it('picks the relative minor when the chords centre on it', () => {
    const chords = timeline([Am, Dm, E7, Am, Am, F, E7, Am]);
    expect(refineKeysWithChords([segment(0, 'major')], flat, chords)).toMatchObject([
      segment(9, 'minor'),
    ]);
  });

  it('leaves a segment without major or minor chords alone', () => {
    const chords: ChordEstimate[] = [{ start: 0, end: 16, chord: null }];
    expect(refineKeysWithChords([segment(7, 'major')], flat, chords)).toMatchObject([
      segment(7, 'major'),
    ]);
  });

  it('merges neighbouring segments that end up in the same key', () => {
    const chords = timeline([Dm, G7, C, C, Dm, G7, C, C]);
    const keys = [segment(7, 'major', 0, 8), segment(0, 'major', 8, 16)];
    expect(refineKeysWithChords(keys, flat, chords)).toMatchObject([segment(0, 'major')]);
  });

  it('is surer of a cadencing ii–V–I than of a loop that could be I–V or IV–I', () => {
    const [clear] = confidence(timeline([Dm, G7, C, C, Dm, G7, C, C]));
    const G = { root: 7, quality: 'maj' } as const;
    const [unsure] = confidence(timeline([C, G, C, G, C, G, C, G]));
    expect(clear).toBeGreaterThan(0.5);
    expect(unsure).toBeLessThan(0.25);
    expect(clear).toBeGreaterThan(unsure ?? 1);
  });

  it('names the runner-up neighbour as the rival', () => {
    const G = { root: 7, quality: 'maj' } as const;
    const [loop] = refineKeysWithChords(
      [segment(0, 'major')],
      flat,
      timeline([C, G, C, G, C, G, C, G]),
    );
    // Ending on G tips the loop to G major; C major, a fifth below, is the rival.
    expect(loop).toMatchObject({ tonic: 7, mode: 'major', rival: { tonic: 0, mode: 'major' } });
    const [cadence] = refineKeysWithChords([segment(0, 'major')], flat, timeline([Dm, G7, C, C]));
    expect(cadence?.rival).toBeDefined();
    expect(cadence?.rival).not.toEqual({ tonic: 0, mode: 'major' });
  });

  it('has no confidence in a segment without chords whose profile fits every key alike', () => {
    expect(confidence([{ start: 0, end: 16, chord: null }])).toEqual([0]);
  });

  it('averages confidence by length when it merges segments', () => {
    const chords = timeline([Dm, G7, C, C, Dm, G7, C, C, C, C, C, C]);
    const keys = [segment(7, 'major', 0, 16), segment(0, 'major', 16, 24)];
    const parts = [
      confidence(chords.slice(0, 8), [keys[0] ?? segment(7, 'major')])[0] ?? 0,
      confidence(chords.slice(8), [keys[1] ?? segment(0, 'major')])[0] ?? 0,
    ];
    const [merged] = confidence(chords, keys);
    expect(merged).toBeCloseTo((parts[0] ?? 0) * (2 / 3) + (parts[1] ?? 0) * (1 / 3), 9);
  });

  it('with chordKeys, can pick a key a third away from the profile', () => {
    // A loop of C only, read by the profile as E minor: C major is not among E minor's neighbours.
    const chords = timeline([C, C, C, C]);
    expect(
      refineKeysWithChords([segment(4, 'minor')], flat, chords, { chordKeys: false }),
    ).not.toMatchObject([segment(0, 'major')]);
    expect(refineKeysWithChords([segment(4, 'minor')], flat, chords)).toMatchObject([
      segment(0, 'major'),
    ]);
  });

  it('leaves the chord keys out while the tracked tonic triad is heard enough', () => {
    // D dorian's i–IV vamp is also ii–V of G major, where both chords are diatonic.
    const G = { root: 7, quality: 'maj' } as const;
    const chords = timeline([Dm, G, Dm, G, Dm, G, Dm, G]);
    expect(refineKeysWithChords([segment(2, 'minor')], flat, chords)).toMatchObject([
      segment(2, 'minor'),
    ]);
    expect(
      refineKeysWithChords([segment(2, 'minor')], flat, chords, { chordKeysTonicShare: 0.6 }),
    ).toMatchObject([segment(7, 'major')]);
  });

  it('keeps every confidence within 0–1 and never changes the key it picks', () => {
    const chords = timeline([Am, Dm, E7, Am, Am, F, E7, Am]);
    const sure = refineKeysWithChords([segment(0, 'major')], flat, chords, {
      confidenceMargin: 0.01,
    });
    const plain = refineKeysWithChords([segment(0, 'major')], flat, chords);
    expect(sure[0]?.confidence).toBe(1);
    expect(sure.map(({ tonic, mode }) => ({ tonic, mode }))).toEqual(
      plain.map(({ tonic, mode }) => ({ tonic, mode })),
    );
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
