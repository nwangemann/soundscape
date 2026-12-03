import { describe, expect, it } from 'vitest';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import type { Analysis, ChordEstimate, KeyEstimate } from './analysis';
import { correctChord, reharmonize } from './correction';
import {
  explain,
  keyRelation,
  keyRelationLabel,
  type Explanation,
  type ExplanationKind,
} from './explain';
import type { KeyOf } from './harmony';
import { parseKey } from './mode';
import { parseRoman } from './roman';

/**
 * A hand-built analysis: one chord per second, written as Roman numerals in `key`, with numerals
 * and cadences worked out as the app does. `confidence` sets every chord's; `keys` overrides the
 * single key segment.
 */
function analysisOf(
  key: string,
  numerals: string,
  options: { confidence?: number; keyConfidence?: number; keys?: KeyEstimate[] } = {},
): Analysis {
  const parsed = parseKey(key);
  const chords: ChordEstimate[] = numerals.split(' ').map((numeral, i) => ({
    start: i,
    end: i + 1,
    chord: numeral === 'N' ? null : parseRoman(numeral, parsed),
    ...(options.confidence !== undefined && { confidence: options.confidence }),
  }));
  const keys = options.keys ?? [
    {
      start: 0,
      end: chords.length,
      ...parsed,
      ...(options.keyConfidence !== undefined && { confidence: options.keyConfidence }),
    },
  ];
  return reharmonize({ keys }, chords);
}

const ofKind = (explanations: readonly Explanation[], kind: ExplanationKind) =>
  explanations.filter((e) => e.kind === kind);

function only(explanations: readonly Explanation[], kind: ExplanationKind): Explanation {
  const found = ofKind(explanations, kind);
  expect(found, kind).toHaveLength(1);
  return found[0] as Explanation;
}

/** The modulation explained when C major moves to `to` halfway through. */
const modulationTo = (to: string) => {
  const from = parseKey('C major');
  const next = parseKey(to);
  const keys = [
    { start: 0, end: 2, ...from },
    { start: 2, end: 4, ...next },
  ];
  const chords: ChordEstimate[] = [0, 1, 2, 3].map((i) => ({
    start: i,
    end: i + 1,
    chord: i < 2 ? parseRoman('I', from) : parseRoman(next.mode === 'minor' ? 'i' : 'I', next),
  }));
  return only(explain(reharmonize({ keys }, chords)), 'modulation');
};

/** The borrowed-chord text for `numeral` between two I chords in C major. */
const borrowedIn = (numeral: string) =>
  only(explain(analysisOf('C major', `I ${numeral} I`)), 'borrowed').text;

/** Explanations of a test piece's written chords and keys. */
const fromTruth = (id: string) => {
  const piece = PIECES.find((p) => p.id === id);
  if (!piece) throw new Error(id);
  const truth = expandPiece(piece);
  return explain(
    reharmonize(
      { keys: truth.keys },
      truth.chords.map((c) => ({ start: c.start, end: c.end, chord: c })),
    ),
  );
};

const withRival = (confidence: number) => {
  const analysis = analysisOf('C major', 'I V vi IV I', { keyConfidence: confidence });
  const keys = (analysis.keys ?? []).map((k) => ({
    ...k,
    rival: { tonic: 9, mode: 'minor' as const },
  }));
  return only(explain({ ...analysis, keys }), 'key').text;
};

describe('explain: keys', () => {
  it('says what home is in a major key', () => {
    const key = only(explain(analysisOf('C major', 'I IV V I')), 'key');
    expect(key.title).toBe('Key: C major');
    expect(key.text).toBe(
      'C major is home. Most chords come from the C major scale: C (I) is where phrases come to rest, and G (V) pulls back towards it.',
    );
    expect(key.at).toEqual([{ start: 0, end: 4, chordIndex: 0 }]);
    expect(key.tentative).toBeUndefined();
  });

  it('names the raised seventh of a minor key, spelled in the key', () => {
    const key = only(explain(analysisOf('A minor', 'i iv V i')), 'key');
    expect(key.text).toContain('Am (i) is where phrases come to rest');
    expect(key.text).toContain('raise the seventh to G#, which makes V major (E)');
    expect(only(explain(analysisOf('Bb major', 'I V I')), 'key').text).toContain(
      'Bb (I) is where phrases come to rest, and F (V)',
    );
  });

  it('describes a modal key by the note that sets it apart', () => {
    expect(only(explain(analysisOf('D dorian', 'i IV i')), 'key').text).toBe(
      'D dorian is home: a minor scale with a raised sixth (B), which brightens it. D is where the music comes to rest, and chords that use B give the mode its colour.',
    );
    expect(only(explain(analysisOf('G mixolydian', 'I VII I')), 'key').text).toContain(
      'a lowered seventh (F)',
    );
    expect(only(explain(analysisOf('E phrygian', 'i II i')), 'key').text).toContain(
      'a lowered second (F)',
    );
    expect(only(explain(analysisOf('F lydian', 'I II I')), 'key').text).toContain(
      'a raised fourth (B)',
    );
  });

  it('marks everything counted from a low-confidence key as tentative', () => {
    const explanations = explain(analysisOf('C major', 'I iv I', { keyConfidence: 0.1 }));
    for (const e of explanations) {
      expect(e.tentative, e.id).toBe('key');
      expect(e.text).toMatch(
        /Tentative: the key is uncertain, and this reading is counted from it\.$/,
      );
    }
    expect(explain(analysisOf('C major', 'I iv I', { keyConfidence: 0.3 }))[0]?.tentative).toBe(
      undefined,
    );
  });

  it('names the rival of a low-confidence key, and only then', () => {
    expect(withRival(0.1)).toContain(
      'A minor (the relative minor, with the same notes) fits almost as well. Tentative:',
    );
    expect(withRival(0.9)).not.toContain('fits almost as well');
  });

  it('reads two equal keys side by side (after a key correction) as no change of key', () => {
    const analysis = analysisOf('C major', 'I IV V I');
    const [whole] = analysis.keys ?? [];
    if (!whole) throw new Error('no key');
    const half = (whole.start + whole.end) / 2;
    const keys = [
      { ...whole, end: half },
      { ...whole, start: half },
    ];
    expect(explain({ ...analysis, keys }).filter((e) => e.kind === 'modulation')).toEqual([]);
  });

  it('explains each change of key by how the keys relate', () => {
    const dominant = modulationTo('G major');
    expect(dominant.title).toBe('Key change to G major');
    expect(dominant.text).toBe(
      'At 0:02 the music moves to G major, the dominant key, a fifth above C major, a close and bright move. From here the numerals are counted in G major.',
    );
    expect(dominant.at).toEqual([{ start: 2, end: 4, chordIndex: 2 }]);
    expect(dominant.relation).toBe('dominant');
    expect(modulationTo('A minor').relation).toBe('relative');
    expect(modulationTo('Db major').relation).toBe('half step up');
    expect(modulationTo('F major').text).toContain('the subdominant key, a fifth below C major');
    expect(modulationTo('A minor').text).toContain('the relative minor of C major');
    expect(modulationTo('C minor').text).toContain('the parallel minor of C major');
    expect(modulationTo('Db major').text).toContain('a half step up from C major');
    expect(modulationTo('D major').text).toContain('a whole step up from C major');
    expect(modulationTo('F# major').text).toContain('a more distant key from C major');
    expect(modulationTo('B major').text).toContain('a half step down from C major');
    expect(modulationTo('Bb major').text).toContain('a whole step down from C major');
  });
});

const key = (tonic: number, tonality: 'major' | 'minor'): KeyOf => ({ tonic, tonality });

describe('keyRelation', () => {
  const C: KeyOf = { tonic: 0, tonality: 'major' };

  it('names how two keys relate, closest first', () => {
    expect(
      [
        key(0, 'minor'),
        key(9, 'minor'),
        key(7, 'major'),
        key(5, 'major'),
        key(1, 'major'),
        key(2, 'major'),
        key(11, 'major'),
        key(10, 'major'),
        key(6, 'major'),
        key(7, 'minor'),
      ].map((to) => keyRelation(C, to)),
    ).toEqual([
      'parallel',
      'relative',
      'dominant',
      'subdominant',
      'half step up',
      'whole step up',
      'half step down',
      'whole step down',
      'distant',
      'distant',
    ]);
    expect(keyRelation(key(9, 'minor'), C)).toBe('relative');
  });

  it('labels the relation in a few words', () => {
    expect(keyRelationLabel(C, key(9, 'minor'))).toBe('relative minor');
    expect(keyRelationLabel(key(9, 'minor'), C)).toBe('relative major');
    expect(keyRelationLabel(C, key(0, 'minor'))).toBe('parallel minor');
    expect(keyRelationLabel(C, key(7, 'major'))).toBe('dominant');
    expect(keyRelationLabel(C, key(6, 'major'))).toBe('distant key');
  });
});

describe('explain: borrowed chords', () => {
  it('explains the iv borrowed from the parallel minor, with its falling sixth', () => {
    const iv = only(explain(analysisOf('C major', 'I IV iv I')), 'borrowed');
    expect(iv.title).toBe('iv borrowed from C minor');
    expect(iv.text).toBe(
      'iv (Fm) borrows from the parallel minor, C minor: it belongs to that scale, not to C major. Its Ab sinks a half step to G: a wistful, bittersweet sound, often on the way back to I.',
    );
    expect(iv.numeral).toBe('iv');
    expect(iv.at).toEqual([{ start: 2, end: 3, chordIndex: 2 }]);
  });

  it('gives each common borrowed chord in major its own colour, spelled with flats', () => {
    expect(borrowedIn('bVII')).toMatch(/^bVII \(Bb\) borrows .* lowered seventh \(Bb\); bVII–I/);
    expect(borrowedIn('bVI')).toMatch(/^bVI \(Ab\) borrows .* lowered sixth \(Ab\)/);
    expect(borrowedIn('bIII')).toMatch(/^bIII \(Eb\) borrows .* minor third \(Eb\)/);
    expect(borrowedIn('i')).toContain('The home chord turned minor');
    expect(borrowedIn('v')).toContain('A dominant without its leading tone');
  });

  it('explains chords a minor key borrows from the parallel major', () => {
    const iv = only(explain(analysisOf('A minor', 'i IV i')), 'borrowed');
    expect(iv.title).toBe('IV borrowed from A major');
    expect(iv.text).toContain('Its raised sixth (F#) brightens the minor key');
    expect(only(explain(analysisOf('A minor', 'i ii V i')), 'borrowed').text).toContain(
      'makes ii minor instead of diminished',
    );
  });

  it('calls a major ending of a minor piece a Picardy third, and only at the end', () => {
    const picardy = only(explain(analysisOf('A minor', 'i iv V I')), 'borrowed');
    expect(picardy.text).toContain('Picardy third');
    const middle = only(explain(analysisOf('A minor', 'i I VII i')), 'borrowed');
    expect(middle.text).toContain('brightens it for a moment');
    expect(middle.text).not.toContain('Picardy');
  });
});

describe('explain: secondary dominants', () => {
  it('names the chord a secondary dominant points at and its leading tone', () => {
    const explanations = explain(analysisOf('C major', 'I V/vi vi V/V V I'));
    const [toVi, toV] = ofKind(explanations, 'secondary');
    expect(toVi?.title).toBe('V/vi: a dominant pointing at vi');
    expect(toVi?.text).toBe(
      'V/vi (E): a dominant pointing at vi (Am), which follows it. Its third, G#, is not in C major and leans up a half step to A, so for a moment Am sounds like home.',
    );
    expect(toVi?.at).toEqual([{ start: 1, end: 2, chordIndex: 1 }]);
    expect(toV?.text).toContain('V/V is the most common secondary dominant');
    expect(toV?.text).toContain('Its third, F#');
  });

  it('spells the leading tone from the target in flat keys', () => {
    const toIi = only(explain(analysisOf('Bb major', 'I V/ii ii V I')), 'secondary');
    expect(toIi.text).toContain('V/ii (G): a dominant pointing at ii (Cm)');
    expect(toIi.text).toContain('Its third, B, is not in Bb major');
  });

  it('is tentative when the chord it resolves to is uncertain', () => {
    const analysis = analysisOf('C major', 'I V/vi vi I');
    const chords = (analysis.chords ?? []).map((c, i) => ({
      ...c,
      confidence: i === 2 ? 0.1 : 0.9,
    }));
    const secondary = only(explain(reharmonize(analysis, chords)), 'secondary');
    expect(secondary.tentative).toBe('chord');
    expect(secondary.text).toMatch(/Tentative: a chord here is uncertain, so check it by ear\.$/);
  });
});

describe('explain: chromatic and modal chords', () => {
  it('lists the notes of a chromatic chord that fall outside the key', () => {
    // E major moving to F: not a dominant of what follows, and not in C minor either.
    const chromatic = only(explain(analysisOf('C major', 'I III IV I')), 'chromatic');
    expect(chromatic.title).toBe('III: a chromatic chord');
    expect(chromatic.text).toBe(
      'III (E) is chromatic: it uses G#, outside C major, and it is neither borrowed from C minor nor a dominant of the chord after it. Chromatic chords add surprise and colour.',
    );
    expect(only(explain(analysisOf('C major', 'I #iv I')), 'chromatic').text).toContain(
      'it uses F# and C#, outside C major',
    );
  });

  it('names the Neapolitan and says where it goes', () => {
    const toV = only(explain(analysisOf('A minor', 'i bII V i')), 'chromatic');
    expect(toV.title).toBe('bII: the Neapolitan chord');
    expect(toV.text).toContain('bII (Bb) is the Neapolitan chord');
    expect(toV.text).toContain('It usually leads to V, where Bb falls to the leading tone');
    const home = only(explain(analysisOf('E minor', 'i bII i')), 'chromatic');
    expect(home.text).toContain(
      'F sinking a half step to E is the dark sound of the phrygian mode',
    );
  });

  it("explains a chord from a modal key's own scale instead of calling it borrowed", () => {
    const explanations = explain(analysisOf('G mixolydian', 'I VII IV I'));
    expect(ofKind(explanations, 'borrowed')).toEqual([]);
    const own = only(explanations, 'mode');
    expect(own.title).toBe('bVII belongs to G mixolydian');
    expect(own.text).toBe(
      "bVII (F) is part of G mixolydian's own scale, not borrowed: it uses F, the note that sets mixolydian apart from plain major. Chords like this are what make the mode sound the way it does.",
    );
    expect(only(explain(analysisOf('D dorian', 'i IV i')), 'mode').title).toBe(
      'IV belongs to D dorian',
    );
    expect(only(explain(analysisOf('E phrygian', 'i II i')), 'mode').text).toContain('uses F');
  });
});

describe('explain: cadences', () => {
  it('explains an authentic cadence and spans both chords', () => {
    const cadence = only(explain(analysisOf('C major', 'I IV V I')), 'cadence');
    expect(cadence.cadence).toBe('authentic');
    expect(cadence.title).toBe('Authentic cadence: V–I');
    expect(cadence.text).toBe(
      'V to I (G to C): the strongest way to end a phrase. The leading tone (B) rises to the home note (C) and the bass falls a fifth, so the music sounds finished, like a full stop.',
    );
    expect(cadence.at).toEqual([{ start: 2, end: 4, chordIndex: 2 }]);
  });

  it('explains plagal cadences, with the minor iv as wistful', () => {
    const [plagal] = ofKind(explain(analysisOf('C major', 'I V I IV I')), 'cadence').filter(
      (e) => e.cadence === 'plagal',
    );
    expect(plagal?.title).toBe('Plagal cadence: IV–I');
    expect(plagal?.text).toContain('a gentle close with no leading tone');
    expect(plagal?.text).not.toContain('wistful');
    const minor = only(explain(analysisOf('C major', 'I iv I')), 'cadence');
    expect(minor.title).toBe('Plagal cadence: iv–I');
    expect(minor.text).toContain('The minor iv makes the arrival wistful.');
  });

  it('explains deceptive cadences in major and minor', () => {
    const major = only(explain(analysisOf('C major', 'I V vi')), 'cadence');
    expect(major.title).toBe('Deceptive cadence: V–vi');
    expect(major.text).toBe(
      'V to vi (G to Am): V promises the home chord, but the music steps to vi instead. The surprise avoids the full stop and keeps the phrase going.',
    );
    expect(only(explain(analysisOf('A minor', 'i V VI')), 'cadence').title).toBe(
      'Deceptive cadence: V–VI',
    );
  });

  it('groups a repeated cadence', () => {
    const phrases = explain(analysisOf('C major', 'I V I V I V I'));
    const authentic = phrases.find((e) => e.cadence === 'authentic');
    expect(authentic?.at.map((s) => s.start)).toEqual([1, 3, 5]);
  });

  it('explains half cadences and leaves out the motions inside a loop', () => {
    const loop = explain(analysisOf('G major', 'I V vi IV I V vi IV I V vi IV I V'));
    expect(loop.some((e) => e.cadence === 'deceptive' || e.cadence === 'plagal')).toBe(false);
    const half = loop.find((e) => e.cadence === 'half');
    expect(half?.title).toBe('Half cadence: I–V');
    expect(half?.text).toContain('the phrase stops on V instead of home');
  });

  it('is tentative only when every occurrence rests on an uncertain chord', () => {
    const analysis = analysisOf('C major', 'I IV iv I IV iv I');
    const unsure = (indices: number[]) =>
      reharmonize(
        analysis,
        (analysis.chords ?? []).map((c, i) => ({
          ...c,
          confidence: indices.includes(i) ? 0.1 : 0.9,
        })),
      );
    const both = only(explain(unsure([2, 5])), 'borrowed');
    expect(both.tentative).toBe('chord');
    expect(both.at.map((s) => s.tentative)).toEqual(['chord', 'chord']);
    const one = only(explain(unsure([2])), 'borrowed');
    expect(one.tentative).toBeUndefined();
    expect(one.at.map((s) => s.tentative)).toEqual(['chord', undefined]);
    expect(one.text).not.toContain('Tentative');
  });
});

describe('explain', () => {
  it('puts keys first, then the rest in order of first appearance', () => {
    const kinds = explain(analysisOf('C major', 'I V/V V I iv I')).map((e) => e.kind);
    expect(kinds).toEqual(['key', 'secondary', 'cadence', 'borrowed', 'cadence']);
  });

  it('gives nothing for an empty analysis', () => {
    expect(explain({})).toEqual([]);
  });

  it('follows a chord correction', () => {
    const analysis = analysisOf('G major', 'I V vi IV I', { confidence: 0.9 });
    expect(explain(analysis).map((e) => e.cadence ?? e.kind)).toEqual([
      'key',
      'deceptive',
      'plagal',
    ]);
    // vi (Em) corrected to I (G): V–vi becomes the authentic V–I.
    const corrected = reharmonize(
      analysis,
      correctChord(analysis.chords ?? [], 2, { root: 7, quality: 'maj' }),
    );
    expect(explain(corrected).map((e) => e.cadence ?? e.kind)).toEqual([
      'key',
      'authentic',
      'plagal',
    ]);
  });

  it('reads the written harmony of the synthetic test pieces correctly', () => {
    const summary = (id: string) => fromTruth(id).map((e) => e.title);

    expect(summary('cp-05-c-major-secondary')).toEqual([
      'Key: C major',
      'V/vi: a dominant pointing at vi',
      'V/V: a dominant pointing at V',
      'V/ii: a dominant pointing at ii',
      'Authentic cadence: V–I',
    ]);
    expect(summary('pop-04-e-borrowed-iv')).toEqual([
      'Key: E major',
      'iv borrowed from E minor',
      'Plagal cadence: iv–I',
    ]);
    expect(summary('mod-01-c-to-g-pivot')).toEqual([
      'Key: C major',
      'Key change to G major',
      'Authentic cadence: V–I',
      'Authentic cadence: V–I',
    ]);
    expect(summary('modal-02-g-mixolydian')).toEqual([
      'Key: G mixolydian',
      'bVII belongs to G mixolydian',
      'Plagal cadence: IV–I',
    ]);
    expect(summary('cp-04-g-minor-deceptive')).toContain('Deceptive cadence: V–VI');
    const iv = fromTruth('pop-04-e-borrowed-iv').find((e) => e.kind === 'borrowed');
    expect(iv?.text).toContain('iv (Am) borrows from the parallel minor, E minor');
    expect(iv?.text).toContain('Its C sinks a half step to B');
  });
});
