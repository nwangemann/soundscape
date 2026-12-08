import { describe, expect, it } from 'vitest';
import { PIECES } from '../testset/pieces';
import { expandPiece, type GroundTruth, type Piece } from '../testset/score';
import { ANALYZERS } from './analyzers';
import {
  keyRelation,
  majMin,
  majorOrMinor,
  overlay,
  poolBins,
  scoreChords,
  scoreKeys,
  scorePiece,
  scoreBeats,
  scoreBeatLevel,
  scoreCadences,
  scoreNumerals,
  referenceNumerals,
  scoreTempo,
  summarize,
  scoreSections,
} from './metrics';

const truthOf = (sections: Piece['sections'], bpm = 120): GroundTruth =>
  expandPiece({
    id: 't',
    title: 't',
    style: 'pop',
    bpm,
    beatsPerBar: 4,
    texture: 'block',
    drums: false,
    sections,
  });

describe('overlay', () => {
  it('visits each stretch where both lists are constant', () => {
    const seen: [number, string | undefined, string | undefined][] = [];
    overlay(
      [{ start: 0, end: 2, value: 'a' }],
      [
        { start: 1, end: 3, value: 'x' },
        { start: 3, end: 4, value: 'y' },
      ],
      0,
      4,
      (length, a, b) => seen.push([length, a, b]),
    );
    expect(seen).toEqual([
      [1, 'a', undefined],
      [1, 'a', 'x'],
      [1, undefined, 'x'],
      [1, undefined, 'y'],
    ]);
  });
});

describe('keyRelation', () => {
  const C = { tonic: 0, mode: 'major' as const };
  const a = { tonic: 9, mode: 'minor' as const };
  it('names MIREX relations', () => {
    expect(keyRelation(C, C)).toBe('exact');
    expect(keyRelation(C, { tonic: 7, mode: 'major' })).toBe('fifth-above');
    expect(keyRelation(C, { tonic: 5, mode: 'major' })).toBe('fifth-below');
    expect(keyRelation(C, a)).toBe('relative');
    expect(keyRelation(a, C)).toBe('relative');
    expect(keyRelation(C, { tonic: 0, mode: 'minor' })).toBe('parallel');
    expect(keyRelation(C, { tonic: 2, mode: 'major' })).toBe('other');
    expect(keyRelation(C, { tonic: 4, mode: 'minor' })).toBe('other');
    expect(keyRelation(C, undefined)).toBe('missing');
  });

  it('reads modes as major or minor', () => {
    expect(majorOrMinor('mixolydian')).toBe('major');
    expect(majorOrMinor('lydian')).toBe('major');
    expect(majorOrMinor('dorian')).toBe('minor');
    expect(majorOrMinor('phrygian')).toBe('minor');
  });
});

describe('scoreKeys', () => {
  it('weights by time across a modulation', () => {
    const truth = truthOf([
      { key: 'C major', chords: 'I', repeat: 3 },
      { key: 'G major', chords: 'I' },
    ]);
    const score = scoreKeys(truth, [{ start: 0, end: truth.duration, tonic: 0, mode: 'major' }]);
    expect(score.seconds).toBeCloseTo(8, 9);
    expect(score.exact).toBeCloseTo(0.75, 9);
    // The last bar is in G; C is a fifth below, which counts as close but scores 0 in MIREX.
    expect(score.close).toBeCloseTo(1, 9);
    expect(score.mirex).toBeCloseTo(0.75, 9);
  });

  it('scores time without an estimate as missing', () => {
    const truth = truthOf([{ key: 'A minor', chords: 'i i' }]);
    const score = scoreKeys(truth, [{ start: 0, end: 2.5, tonic: 9, mode: 'minor' }]);
    expect(score.exact).toBeCloseTo(0.5, 9);
    expect(score.relations.missing).toBeCloseTo(2, 9);
  });

  it('counts a mixolydian piece read as its major key as exact', () => {
    const truth = truthOf([{ key: 'G mixolydian', chords: 'I VII' }]);
    const score = scoreKeys(truth, [{ start: 0, end: 99, tonic: 7, mode: 'major' }]);
    expect(score.exact).toBe(1);
  });
});

describe('scoreKeys by confidence', () => {
  it("bins exact-key time by the estimate's confidence", () => {
    const truth = truthOf([{ key: 'C major', chords: 'I IV V I' }]);
    const end = truth.keys.at(-1)?.end ?? 0;
    const score = scoreKeys(truth, [
      { start: 0, end: end / 2, tonic: 0, mode: 'major', confidence: 0.8 },
      { start: end / 2, end, tonic: 7, mode: 'major', confidence: 0.3 },
    ]);
    expect(score.byConfidence?.[3]?.correct).toBeCloseTo(score.byConfidence?.[3]?.seconds ?? -1, 9);
    expect(score.byConfidence?.[1]?.correct).toBe(0);
    expect(score.byConfidence?.[1]?.seconds).toBeGreaterThan(0);
  });
});

describe('majMin', () => {
  it('reduces sevenths to their triad and drops other chords', () => {
    expect(majMin({ root: 7, quality: '7' })).toBe('7:maj');
    expect(majMin({ root: 2, quality: 'min7' })).toBe('2:min');
    expect(majMin({ root: 0, quality: 'maj7' })).toBe('0:maj');
    expect(majMin({ root: 11, quality: 'dim' })).toBeUndefined();
    expect(majMin({ root: 0, quality: 'sus4' })).toBeUndefined();
    expect(majMin(null)).toBe('N');
  });
});

describe('scoreChords', () => {
  const truth = truthOf([{ key: 'C major', chords: 'I V7 vii° I' }]);
  // Lead-in 0.5 s, four 2 s bars, tail 1.5 s: 10 s in all, of which 2 s (vii°) is out of vocabulary.

  it('scores a perfect estimate, with silence as N, at 100%', () => {
    const chords = [
      { start: 0, end: 0.5, chord: null },
      ...truth.chords.map((c) => ({ start: c.start, end: c.end, chord: c })),
    ];
    const score = scoreChords(truth, chords);
    expect(score.majMin).toBe(1);
    expect(score.root).toBe(1);
    expect(score.excluded).toBeCloseTo(2, 9);
    expect(score.seconds).toBeCloseTo(8, 9);
  });

  it('accepts a triad for a seventh and treats uncovered time as N', () => {
    const score = scoreChords(truth, [
      { start: 0.5, end: 2.5, chord: { root: 0, quality: 'maj' } },
      { start: 2.5, end: 4.5, chord: { root: 7, quality: 'maj' } },
    ]);
    // Right: lead-in (N) 0.5 + C 2 + G 2 + tail (N) 1.5 = 6 of 8 scored seconds; the last C is missed.
    expect(score.majMin).toBeCloseTo(6 / 8, 9);
  });

  it('gives root credit when only the quality is wrong', () => {
    const score = scoreChords(truth, [{ start: 0, end: 10, chord: { root: 0, quality: 'min' } }]);
    expect(score.majMin).toBe(0);
    expect(score.root).toBeCloseTo(4 / 10, 9);
  });

  it('splits scored time into confidence bins, right and wrong', () => {
    const score = scoreChords(truth, [
      { start: 0.5, end: 2.5, chord: { root: 0, quality: 'maj' }, confidence: 0.9 },
      { start: 2.5, end: 4.5, chord: { root: 2, quality: 'min' }, confidence: 0.1 },
      { start: 4.5, end: 6.5, chord: { root: 7, quality: 'maj' }, confidence: 0.5 },
    ]);
    // vii° (4.5–6.5) is out of vocabulary, so the 0.5 bin stays empty; uncovered time has no bin.
    expect(score.byConfidence).toEqual([
      { seconds: 2, correct: 0 },
      { seconds: 0, correct: 0 },
      { seconds: 0, correct: 0 },
      { seconds: 2, correct: 2 },
    ]);
    expect(scoreChords(truth, [{ start: 0, end: 10, chord: null }]).byConfidence).toBeUndefined();
  });
});

const bin = (seconds: number, correct: number) => ({ seconds, correct });

describe('poolBins', () => {
  it('adds bins from several pieces', () => {
    expect(
      poolBins([
        [bin(1, 0), bin(2, 1), bin(0, 0), bin(4, 4)],
        [bin(1, 1), bin(0, 0), bin(3, 2), bin(1, 1)],
      ]),
    ).toEqual([bin(2, 1), bin(2, 1), bin(3, 2), bin(5, 5)]);
  });
});

describe('scoreTempo', () => {
  const truth = truthOf([{ key: 'C major', chords: 'I' }], 100);
  it('allows 4% and reports octave errors separately', () => {
    expect(scoreTempo(truth, 103.9).correct).toBe(true);
    expect(scoreTempo(truth, 104.1).correct).toBe(false);
    expect(scoreTempo(truth, 200).correct).toBe(false);
    expect(scoreTempo(truth, 200).correctAnyOctave).toBe(true);
    expect(scoreTempo(truth, 50).correctAnyOctave).toBe(true);
    expect(scoreTempo(truth, 150).correctAnyOctave).toBe(false);
    expect(scoreTempo(truth, 90).error).toBeCloseTo(0.1, 9);
  });
});

describe('scoreBeats', () => {
  const reference = [1, 2, 3, 4];
  it('counts beats within 70 ms, each reference beat once', () => {
    expect(scoreBeats(reference, [1.05, 2.06, 3, 4]).fMeasure).toBe(1);
    expect(scoreBeats(reference, [1.08, 2, 3, 4]).recall).toBe(0.75);
    expect(scoreBeats(reference, [1, 1.01, 2, 3, 4]).precision).toBe(0.8);
  });

  it('gives half precision for double tempo', () => {
    const double = [1, 1.5, 2, 2.5, 3, 3.5, 4];
    const score = scoreBeats(reference, double);
    expect(score.recall).toBe(1);
    expect(score.precision).toBeCloseTo(4 / 7, 9);
  });

  it('scores nothing as zero', () => {
    expect(scoreBeats(reference, []).fMeasure).toBe(0);
  });
});

/** Beats every `step` seconds from `start`, up to 17 s. */
const grid = (start: number, step: number) =>
  Array.from({ length: Math.floor(16 / step) + 1 }, (_, i) => start + step * i).filter(
    (t) => t <= 17,
  );

describe('scoreBeatLevel', () => {
  // 33 beats at 0.5 s, from 1 s.
  const reference = Array.from({ length: 33 }, (_, i) => 1 + 0.5 * i);
  it('names the level and phase the beats sit at', () => {
    expect(scoreBeatLevel(reference, reference)).toEqual({ level: 'right', fAnyLevel: 1 });
    expect(scoreBeatLevel(reference, grid(1.25, 0.5)).level).toBe('offbeat');
    expect(scoreBeatLevel(reference, grid(1, 0.25)).level).toBe('double');
    expect(scoreBeatLevel(reference, grid(1, 1)).level).toBe('half');
    expect(scoreBeatLevel(reference, grid(1.5, 1)).level).toBe('half');
    expect(scoreBeatLevel(reference, grid(1, 1 / 3)).level).toBe('threeHalves');
    expect(scoreBeatLevel(reference, grid(1.5, 0.75)).level).toBe('twoThirds');
  });

  it('scores the best level as if it were right', () => {
    const offbeat = scoreBeatLevel(reference, grid(1.25, 0.5));
    expect(offbeat.fAnyLevel).toBeGreaterThan(0.95);
    expect(scoreBeats(reference, grid(1.25, 0.5)).fMeasure).toBe(0);
  });

  it('follows a reference whose tempo drifts', () => {
    const drifting = reference.map((t, i) => t + 0.002 * i * i);
    const between = drifting.slice(1).map((t, i) => ((drifting[i] ?? 0) + t) / 2);
    expect(scoreBeatLevel(drifting, between).level).toBe('offbeat');
  });

  it('calls scattered beats other', () => {
    const scattered = [1.2, 3.9, 7.33, 11.1, 15.6];
    expect(scoreBeatLevel(reference, scattered).level).toBe('other');
    expect(scoreBeatLevel([1], [1]).level).toBe('other');
  });

  it('reads a tracker that slips off the beat halfway as neither double nor right', () => {
    const slipping = [
      ...grid(1, 0.5).filter((t) => t < 9),
      ...grid(9.25, 0.5).filter((t) => t < 17),
    ];
    const score = scoreBeatLevel(reference, slipping);
    expect(score.level).not.toBe('double');
    expect(score.fAnyLevel).toBeCloseTo(0.5, 1);
  });
});

describe('downbeats and meter', () => {
  const truth = expandPiece({
    id: 't',
    title: 't',
    style: 'pop',
    bpm: 120,
    beatsPerBar: 4,
    texture: 'pulse',
    drums: true,
    sections: [{ key: 'C major', chords: 'I IV V I' }],
  });
  const { beats, downbeats } = truth;
  const analysis = (tempo: number, bars: readonly number[], beatsPerBar = 4) => ({
    tempo,
    beats,
    downbeats: bars,
    beatsPerBar,
  });

  it('scores an exact copy 100% and the right meter', () => {
    const score = scorePiece(truth, analysis(120, downbeats));
    expect(score.downbeats?.fMeasure).toBe(1);
    expect(score.meter).toEqual({ estimate: 4, correct: true });
  });

  it('scores bars shifted by one beat 0%', () => {
    const shifted = beats.filter((_, i) => i % 4 === 1);
    expect(scorePiece(truth, analysis(120, shifted)).downbeats?.fMeasure).toBe(0);
  });

  it('gives half precision for a bar every 2nd beat of 4/4', () => {
    const halves = beats.filter((_, i) => i % 2 === 0);
    const score = scorePiece(truth, analysis(120, halves, 2)).downbeats;
    expect(score?.precision).toBe(0.5);
    expect(score?.recall).toBe(1);
    expect(scorePiece(truth, analysis(120, halves, 2)).meter?.correct).toBe(false);
  });

  it('does not score meter at double tempo', () => {
    const score = scorePiece(truth, analysis(240, downbeats));
    expect(score.downbeats).toBeDefined();
    expect(score.meter).toBeUndefined();
  });

  it('summarises downbeat F as a mean and meter as a share', () => {
    const summary = summarize([
      scorePiece(truth, analysis(120, downbeats)),
      scorePiece(
        truth,
        analysis(
          120,
          beats.filter((_, i) => i % 4 === 1),
          3,
        ),
      ),
    ]);
    expect(summary.downbeats).toEqual({ fMeasure: 0.5, pieces: 2 });
    expect(summary.meter).toEqual({ correct: 0.5, pieces: 2 });
  });
});

describe('analyzers', () => {
  const silence = { samples: new Float32Array(10), sampleRate: 10 };

  it('the oracle scores 100% on every piece', () => {
    const scores = PIECES.map((p) => {
      const truth = expandPiece(p);
      return scorePiece(truth, ANALYZERS.oracle(silence, truth));
    });
    const summary = summarize(scores);
    expect(summary.key).toEqual({ mirex: 1, exact: 1, close: 1 });
    expect(summary.chords?.root).toBeCloseTo(1, 9);
    expect(summary.chords?.majMin).toBeCloseTo(1, 9);
    expect(summary.numerals?.accuracy).toBeCloseTo(1, 9);
    expect(summary.cadences).toMatchObject({ precision: 1, recall: 1, fMeasure: 1 });
    const audible = PIECES.filter((p) => expandPiece(p).beatAudible).length;
    expect(summary.tempo).toEqual({
      correct: 1,
      correctAnyOctave: 1,
      meanError: 0,
      pieces: audible,
    });
    expect(summary.beats).toMatchObject({ fMeasure: 1, fAnyLevel: 1, pieces: audible });
    expect(summary.beats?.levels.right).toBe(audible);
    expect(summary.downbeats).toEqual({ fMeasure: 1, pieces: audible });
    expect(summary.meter).toEqual({ correct: 1, pieces: audible });
  });

  it('does not score tempo or beats where the beat cannot be heard', () => {
    const held = PIECES.find((p) => !expandPiece(p).beatAudible) as Piece;
    const truth = expandPiece(held);
    const score = scorePiece(truth, ANALYZERS.oracle(silence, truth));
    expect(score.tempo).toBeUndefined();
    expect(score.beats).toBeUndefined();
    expect(score.key).toBeDefined();
  });
});

describe('numerals and cadences', () => {
  const truth = truthOf([{ key: 'C major', chords: 'I IV V7 I' }]);

  it('scores numerals by time, so a wrong key costs every chord in it', () => {
    const shifted = referenceNumerals(truth).map((n) => ({ ...n, numeral: 'x' }));
    expect(scoreNumerals(truth, referenceNumerals(truth)).accuracy).toBe(1);
    expect(scoreNumerals(truth, shifted).accuracy).toBe(0);
    expect(scoreNumerals(truth, []).seconds).toBeCloseTo(8, 9);
  });

  it('matches cadences by type within the window', () => {
    const at = truth.chords[3]?.start ?? 0;
    expect(
      scoreCadences(truth, [{ time: at + 0.2, type: 'authentic', from: 'V', to: 'I' }]),
    ).toEqual({
      hits: 1,
      reference: 1,
      estimated: 1,
    });
    expect(scoreCadences(truth, [{ time: at, type: 'plagal', from: 'IV', to: 'I' }]).hits).toBe(0);
    expect(
      scoreCadences(truth, [{ time: at + 0.5, type: 'authentic', from: 'V', to: 'I' }]).hits,
    ).toBe(0);
  });
});

describe('scoreSections', () => {
  const form = [
    { start: 0, end: 10, label: 'verse' },
    { start: 10, end: 20, label: 'chorus' },
    { start: 20, end: 30, label: 'verse' },
    { start: 30, end: 40, label: 'chorus' },
  ];

  it('scores the reference itself, under other names, as perfect', () => {
    const renamed = form.map((s) => ({ ...s, label: s.label === 'verse' ? 'A' : 'B' }));
    expect(scoreSections(form, renamed)).toEqual({ boundaryF: [1, 1], pairwiseF: 1, reference: 4 });
  });

  it('counts boundaries within each window, not the start of the music', () => {
    const late = form.map((s, i) => ({ ...s, start: i === 0 ? 0 : s.start + 1 }));
    const score = scoreSections(form, late);
    expect(score.boundaryF).toEqual([0, 1]);
  });

  it('gives no pairwise credit to one section over everything', () => {
    const one = [{ start: 0, end: 40, label: 'A' }];
    const score = scoreSections(form, one);
    expect(score.boundaryF).toEqual([0, 0]);
    // Every pair is "same" in the estimate; a third of them are in the reference.
    expect(score.pairwiseF).toBeGreaterThan(0.6);
    expect(score.pairwiseF).toBeLessThan(0.7);
  });

  it('is scored by the oracle on a form piece and skipped elsewhere', () => {
    const withForm = PIECES.find((p) => p.style === 'form');
    const without = PIECES.find((p) => p.style === 'pop');
    if (!withForm || !without) throw new Error('missing pieces');
    const audio = { samples: new Float32Array(1), sampleRate: 1 };
    const truth = expandPiece(withForm);
    expect(scorePiece(truth, ANALYZERS.oracle(audio, truth)).sections).toMatchObject({
      boundaryF: [1, 1],
      pairwiseF: 1,
    });
    const plain = expandPiece(without);
    expect(scorePiece(plain, ANALYZERS.oracle(audio, plain)).sections).toBeUndefined();
  });
});

describe('feel score', () => {
  const truth = { ...truthOf([{ key: 'C major', chords: 'I IV V I' }]), beatAudible: true };

  it('leaves the feel unscored where the beat cannot be heard', () => {
    expect(scorePiece({ ...truth, beatAudible: false }, { feel: 'simple' }).feel).toBeUndefined();
  });

  it('scores the reported feel against the truth, and summarizes what read compound', () => {
    const right = scorePiece(truth, { feel: 'simple' });
    const wrong = scorePiece(truth, { feel: 'compound' });
    expect(right.feel).toEqual({ estimate: 'simple', correct: true });
    expect(wrong.feel).toEqual({ estimate: 'compound', correct: false });
    expect(scorePiece(truth, {}).feel).toBeUndefined();
    expect(summarize([right, wrong]).feel).toEqual({
      pieces: 2,
      compound: 1,
      labelled: 2,
      correct: 0.5,
    });
  });

  it('counts the feel of recordings without a feel label, unscored', () => {
    const { feel: _, ...unlabelled } = truth;
    const score = scorePiece(unlabelled, { feel: 'compound' });
    expect(score.feel).toEqual({ estimate: 'compound' });
    expect(summarize([score]).feel).toEqual({ pieces: 1, compound: 1, labelled: 0 });
  });

  it('gives a 12/8 piece a compound truth', () => {
    const piece = PIECES.find((p) => p.subdivision === 3);
    expect(piece && expandPiece(piece).feel).toBe('compound');
  });
});
