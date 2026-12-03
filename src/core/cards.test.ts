import { describe, expect, it } from 'vitest';
import { allCards, cardFor, exampleChords, type TeachingCard } from './cards.ts';
import type { Explanation, ExplanationKind, KeyRelation } from './explain.ts';
import type { CadenceType } from './harmony.ts';
import { chordName } from './spelling.ts';

const explanation = (kind: ExplanationKind, extra: Partial<Explanation> = {}): Explanation => ({
  id: kind,
  kind,
  title: '',
  text: '',
  at: [],
  ...extra,
});

const card = (e: Explanation): TeachingCard => {
  const found = cardFor(e);
  if (!found) throw new Error(`no card for ${e.kind}`);
  return found;
};

const CADENCES: readonly CadenceType[] = ['authentic', 'plagal', 'deceptive', 'half'];
const RELATIONS: readonly KeyRelation[] = [
  'dominant',
  'subdominant',
  'relative',
  'parallel',
  'half step up',
  'whole step up',
  'half step down',
  'whole step down',
  'distant',
];

/** Every card an explanation can lead to. */
const reachable = [
  ...CADENCES.map((cadence) => card(explanation('cadence', { cadence }))),
  ...(['borrowed', 'secondary', 'chromatic', 'mode'] as const).map((kind) =>
    card(explanation(kind)),
  ),
  ...RELATIONS.map((relation) => card(explanation('modulation', { relation }))),
];

/** The chords each example plays, as the plan's table gives them (the first key is C major). */
const TABLE: Readonly<Record<string, string>> = {
  'cadence-authentic': 'C F G7 C',
  'cadence-plagal': 'C G C F C',
  'cadence-deceptive': 'C F G7 Am',
  'cadence-half': 'C Am F G',
  borrowed: 'C F Fm C',
  secondary: 'C D7 G7 C',
  chromatic: 'C Db G7 C',
  mode: 'C Bb F C',
  'modulation-dominant': 'C D7 G | G C D7 G',
  'modulation-subdominant': 'C C7 F | F Bb C7 F',
  'modulation-relative': 'C E7 Am | Am Dm E7 Am',
  'modulation-parallel': 'C F G7 C | Cm Fm G7 Cm',
  'modulation-distant': 'C F G7 C | E A B7 E',
};

const STEP_TABLE: Readonly<Record<string, string>> = {
  'half step up': 'C F G7 C | Db Gb Ab7 Db',
  'whole step up': 'C F G7 C | D G A7 D',
  'half step down': 'C F G7 C | B E F#7 B',
  'whole step down': 'C F G7 C | Bb Eb F7 Bb',
};

/** The example's chord names, a "|" where the key changes. */
function played(c: TeachingCard): string {
  const chords = exampleChords(c.example);
  const first = c.example.numerals.trim().split(/\s+/).length;
  // Flats throughout, as the table writes them (Db, Bb), except in B major (F#7).
  const names = chords.map(({ chord, key }) => chordName(chord, key.tonic !== 11));
  return [names.slice(0, first), names.slice(first)]
    .filter((part) => part.length > 0)
    .map((part) => part.join(' '))
    .join(' | ');
}

describe('cardFor', () => {
  it('gives a card for every kind of explanation but the home key', () => {
    expect(cardFor(explanation('key'))).toBeUndefined();
    expect(reachable).toHaveLength(CADENCES.length + 4 + RELATIONS.length);
  });

  it('gives nothing for a cadence or key change it cannot place', () => {
    expect(cardFor(explanation('cadence'))).toBeUndefined();
    expect(cardFor(explanation('modulation'))).toBeUndefined();
  });

  it('picks the cadence card by type and the key-change card by relation', () => {
    expect(card(explanation('cadence', { cadence: 'plagal' })).id).toBe('cadence-plagal');
    expect(card(explanation('modulation', { relation: 'relative' })).id).toBe(
      'modulation-relative',
    );
    const down = card(explanation('modulation', { relation: 'half step down' }));
    expect(down.id).toBe('modulation-step');
    expect(down.title).toBe('Moving the key down a half step');
    expect(down.paragraphs[0]).toContain('down a half step');
  });
});

describe('the cards', () => {
  it('have unique ids, apart from the step card in its four wordings', () => {
    const ids = allCards().map((c) => c.id);
    const steps = ids.filter((id) => id === 'modulation-step');
    expect(steps).toHaveLength(4);
    const others = ids.filter((id) => id !== 'modulation-step');
    expect(new Set(others).size).toBe(others.length);
    expect(new Set(ids)).toEqual(new Set(reachable.map((c) => c.id)));
  });

  it('keep to two or three paragraphs of at most three sentences', () => {
    for (const c of allCards()) {
      expect(c.paragraphs.length, c.id).toBeGreaterThanOrEqual(2);
      expect(c.paragraphs.length, c.id).toBeLessThanOrEqual(3);
      for (const paragraph of c.paragraphs) {
        const sentences = paragraph.split(/(?<=[.!?])\s+(?=[A-Z"])/);
        expect(sentences.length, `${c.id}: ${paragraph}`).toBeLessThanOrEqual(3);
        expect(paragraph, c.id).toMatch(/[.!?]$/);
      }
      expect(c.example.caption, c.id).toMatch(/[.!?]$/);
    }
  });

  it('play the chords the table gives', () => {
    for (const c of allCards().filter((each) => each.id !== 'modulation-step')) {
      expect(played(c), c.id).toBe(TABLE[c.id]);
    }
    for (const relation of Object.keys(STEP_TABLE) as KeyRelation[]) {
      expect(played(card(explanation('modulation', { relation })))).toBe(STEP_TABLE[relation]);
    }
  });
});

describe('exampleChords', () => {
  it('reads lengths in beats, a bar each by default', () => {
    const chords = exampleChords({ key: 'C major', numerals: 'I V7:2 I:2', caption: '' });
    expect(chords.map((c) => c.beats)).toEqual([4, 2, 2]);
    expect(chords[1]?.chord).toEqual({ root: 7, quality: '7' });
  });

  it('refuses a bad length', () => {
    expect(() => exampleChords({ key: 'C major', numerals: 'I:0', caption: '' })).toThrow(
      RangeError,
    );
  });
});
