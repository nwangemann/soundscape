// Teaching cards: a short lesson behind each kind of explanation, with a progression to hear.
import type { Chord } from './chord.ts';
import type { Explanation, KeyRelation } from './explain.ts';
import type { CadenceType } from './harmony.ts';
import { parseKey, type Key } from './mode.ts';
import { parseRoman } from './roman.ts';

/** One run of numerals in one key: "I IV V7 I" in "C major", as the test pieces write them. */
export interface ExamplePart {
  /** A key as `parseKey` reads it: "C major", "A minor". */
  readonly key: string;
  /** Space-separated numerals, each optionally "numeral:beats"; a bar each by default. */
  readonly numerals: string;
}

/** The progression a card plays: one part, or a part and the part after a key change. */
export interface CardExample extends ExamplePart {
  /** The same music after a change of key; only modulation cards have it. */
  readonly after?: ExamplePart;
  /** One sentence on what to listen for. */
  readonly caption: string;
}

export interface TeachingCard {
  /** Stable: "cadence-authentic", "modulation-step". */
  readonly id: string;
  readonly title: string;
  /** Two or three paragraphs of at most three sentences each. */
  readonly paragraphs: readonly string[];
  readonly example: CardExample;
}

/** One chord of an example, in the order it plays. */
export interface ExampleChord {
  readonly numeral: string;
  readonly key: Key;
  readonly chord: Chord;
  /** Its length in beats. */
  readonly beats: number;
}

/** Beats per bar in the examples: every chord lasts a bar unless it says otherwise. */
export const EXAMPLE_BEATS_PER_BAR = 4;

const C = 'C major';

const CADENCES: Readonly<Record<CadenceType, TeachingCard>> = {
  authentic: {
    id: 'cadence-authentic',
    title: 'Why V to I sounds like a full stop',
    paragraphs: [
      'The dominant chord, V, holds the leading tone: the note a half step under home (B in C major). That note wants to rise to home, so V leans hard towards I.',
      'Add the seventh and V7 leans harder. Its seventh (F over G) wants to fall a half step to E, and B and F together make a tense interval that eases as both notes move.',
      'With the bass falling a fifth from G to C as well, every voice arrives at once. That is why the end of so many songs, hymns and symphonies is V7 to I.',
    ],
    example: {
      key: C,
      numerals: 'I IV V7 I',
      caption: 'Listen for the G7 straining towards the last C, and the rest when it arrives.',
    },
  },
  plagal: {
    id: 'cadence-plagal',
    title: 'IV to I: the "Amen" close',
    paragraphs: [
      'A plagal cadence closes from IV, the chord a fifth below home, instead of from V. It is the "Amen" sung at the end of hymns.',
      'IV has no leading tone, so nothing strains upwards into home. The common note C is held, and the others step gently down: F to E, A to G.',
      'It sounds like a softer, warmer ending, often added after a phrase has already closed. Rock and gospel lean on it for exactly that glow.',
    ],
    example: {
      key: C,
      numerals: 'I V I IV I',
      caption: 'The first close comes from G; the second, from F, settles rather than arrives.',
    },
  },
  deceptive: {
    id: 'cadence-deceptive',
    title: 'V to vi: the expected ending that swerves',
    paragraphs: [
      'After V7 the ear is sure that I comes next. A deceptive cadence goes to vi instead: A minor where C was expected.',
      'Am shares two notes with C (C and E), so the move still sounds smooth and close. But its bass is A, not C, so it does not feel like home.',
      'The surprise keeps the phrase going. Songwriters use it to stretch a section or to set up the real ending a little later.',
    ],
    example: {
      key: C,
      numerals: 'I IV V7 vi',
      caption: 'Listen for the G7 promising C, and the Am that answers instead.',
    },
  },
  half: {
    id: 'cadence-half',
    title: 'Stopping on V: a comma, not a full stop',
    paragraphs: [
      'A half cadence pauses on V instead of resolving it. The phrase ends with the leading tone still hanging in the air.',
      'It works like a comma, or a question waiting for its answer. Very often the next phrase starts the same way and finishes on I.',
    ],
    example: {
      key: C,
      numerals: 'I vi IV V',
      caption: 'The phrase stops on G and leaves you waiting for C.',
    },
  },
};

const CHORD_CARDS: Readonly<Record<'borrowed' | 'secondary' | 'chromatic' | 'mode', TeachingCard>> =
  {
    borrowed: {
      id: 'borrowed',
      title: 'Borrowing a chord from the parallel key',
      paragraphs: [
        'C major and C minor share a home note, and music borrows freely between them. A borrowed chord is one taken from the other key for a moment.',
        'The minor iv (F minor in C major) is the most common. Its Ab falls a half step to G, which sounds wistful, even when the song is bright.',
        'Nothing modulates: the home key stays C major. The borrowed chord is a passing change of colour.',
      ],
      example: {
        key: C,
        numerals: 'I IV iv I',
        caption: 'F turns into F minor: listen for the A dropping to Ab, then to G in the last C.',
      },
    },
    secondary: {
      id: 'secondary',
      title: 'Secondary dominants: a V for another chord',
      paragraphs: [
        'Any major or minor chord in the key can have its own dominant, a fifth above it. V7/V, read "five of five", is the dominant of G in C major: D7.',
        'D7 holds F#, a note from outside C major. It is the leading tone of G, so for a moment G feels like the home it must go to.',
        'The pull adds momentum on the way to V. Once G arrives, the music carries on in C as before.',
      ],
      example: {
        key: C,
        numerals: 'I V7/V V7 I',
        caption: 'Listen for the F# in D7 lifting into G, then G7 back home to C.',
      },
    },
    chromatic: {
      id: 'chromatic',
      title: 'A chromatic chord: colour from outside the key',
      paragraphs: [
        'A chromatic chord takes notes from neither the key nor its parallel minor. Here Db major, a half step above home, stands in for the usual ii or IV.',
        'Its notes slide into the dominant by small steps: Ab down to G, Db down to B, while F stays as the seventh of G7. The approach to V sounds darker and more dramatic.',
        'Chromatic chords are rarer, so the ear hears them as a deliberate splash of colour. The key itself does not change.',
      ],
      example: {
        key: C,
        numerals: 'I bII V7 I',
        caption: 'The Db chord is the stranger: listen for it sliding down into G7.',
      },
    },
    mode: {
      id: 'mode',
      title: 'Modes: the scale itself is different',
      paragraphs: [
        'A mode is a scale with the same home note but one or two notes moved. C mixolydian is C major with Bb in place of B.',
        'In that scale Bb major is a chord of the key, not a borrowed one. Bb to F to C is the sound of countless rock songs.',
        'With no B, there is no leading tone pulling upwards. Home is reached from Bb, a step below, or from F, and the arrival sounds open and relaxed.',
      ],
      example: {
        key: C,
        numerals: 'I bVII IV I',
        caption: 'C, Bb, F, C: no chord with a B, so home arrives without a pull.',
      },
    },
  };

const MODULATIONS: Readonly<Record<string, TeachingCard>> = {
  dominant: {
    id: 'modulation-dominant',
    title: 'Moving to the dominant key',
    paragraphs: [
      'The dominant key starts a fifth above home: G major from C major. Its scale differs by a single note, F# in place of F.',
      'Because so much is shared, the move sounds smooth. The new sharp makes it sound brighter, like stepping into the light.',
      'Classical pieces in major keys usually go there for their second theme. A secondary dominant (D7) is the usual way in.',
    ],
    example: {
      key: C,
      numerals: 'I V7/V V',
      after: { key: 'G major', numerals: 'I IV V7 I' },
      caption: 'D7 points to G, and G then stays home, with its own D7 leading back to it.',
    },
  },
  subdominant: {
    id: 'modulation-subdominant',
    title: 'Moving to the subdominant key',
    paragraphs: [
      'The subdominant key starts a fifth below home: F major from C major. Its scale differs by one note, Bb in place of B.',
      'Adding a flat makes it sound warmer and more relaxed than the move up a fifth. Pieces often go there near the end, to wind down.',
    ],
    example: {
      key: C,
      numerals: 'I V7/IV IV',
      after: { key: 'F major', numerals: 'I IV V7 I' },
      caption: 'C7 turns C into the dominant of F; F then becomes the new home.',
    },
  },
  relative: {
    id: 'modulation-relative',
    title: 'Moving to the relative key',
    paragraphs: [
      'Every major key shares all its notes with a minor key: C major with A minor. They are relative keys.',
      'Moving between them changes no notes, only which one feels like home. The colour turns darker or lighter while the material stays the same.',
      'The raised leading tone of the minor key (G# in A minor) is the clue that the home has moved.',
    ],
    example: {
      key: C,
      numerals: 'I V7/vi vi',
      after: { key: 'A minor', numerals: 'i iv V7 i' },
      caption: 'E7 brings in G# and makes A minor the new home.',
    },
  },
  parallel: {
    id: 'modulation-parallel',
    title: 'Moving to the parallel key',
    paragraphs: [
      'Parallel keys share their home note but not their scale: C major and C minor. Three notes change, E, A and B becoming Eb, Ab and Bb.',
      'The home stays put, so the change is one of mood rather than place. Major to minor sounds like a cloud passing over; minor to major like the sun coming out.',
    ],
    example: {
      key: C,
      numerals: 'I IV V7 I',
      after: { key: 'C minor', numerals: 'i iv V7 i' },
      caption: 'The same steps twice, first in C major, then in C minor.',
    },
  },
  distant: {
    id: 'modulation-distant',
    title: 'Moving to a distant key',
    paragraphs: [
      'A distant key shares few notes with the one before it: E major and C major share only three. The ear cannot slide from one to the other.',
      'So the change sounds like a cut to a new scene. Film music and later Romantic composers use such jumps for surprise or a sudden change of mood.',
    ],
    example: {
      key: C,
      numerals: 'I IV V7 I',
      after: { key: 'E major', numerals: 'I IV V7 I' },
      caption: 'The same phrase in C, then in E: listen for the jolt where the key changes.',
    },
  },
};

/** For each step: how the text names it, and the key the example moves to from C major. */
const STEPS: Readonly<Partial<Record<KeyRelation, { words: string; key: string }>>> = {
  'half step up': { words: 'up a half step', key: 'Db major' },
  'whole step up': { words: 'up a whole step', key: 'D major' },
  'half step down': { words: 'down a half step', key: 'B major' },
  'whole step down': { words: 'down a whole step', key: 'Bb major' },
};

/** The step card, naming the step the music takes ("up a whole step"). */
function stepCard(relation: KeyRelation): TeachingCard | undefined {
  const step = STEPS[relation];
  if (!step) return undefined;
  const up = relation.endsWith('up');
  return {
    id: 'modulation-step',
    title: `Moving the key ${step.words}`,
    paragraphs: [
      `Here the whole song moves ${step.words}: every chord, every note of the melody, at once. Few notes are shared, so it is heard as a shift, not a journey.`,
      up
        ? "Going up lifts the energy, which is why pop songs so often do it for the last chorus. It is sometimes called the truck driver's gear change."
        : 'Going down lowers the energy and sounds like a release, or a step back before the song builds again.',
    ],
    example: {
      key: C,
      numerals: 'I IV V7 I',
      after: { key: step.key, numerals: 'I IV V7 I' },
      caption: `The same phrase twice, the second time ${step.words}.`,
    },
  };
}

/** Every card: one per id, and the step card in each of its four wordings. */
export function allCards(): TeachingCard[] {
  return [
    ...Object.values(CADENCES),
    ...Object.values(CHORD_CARDS),
    ...Object.values(MODULATIONS),
    ...(['half step up', 'whole step up', 'half step down', 'whole step down'] as const).flatMap(
      (relation) => stepCard(relation) ?? [],
    ),
  ];
}

/**
 * The card behind an explanation: by its kind, then its cadence type or, for a key change, how
 * the keys relate. The home key itself has none.
 */
export function cardFor(explanation: Explanation): TeachingCard | undefined {
  switch (explanation.kind) {
    case 'key':
      return undefined;
    case 'cadence':
      return explanation.cadence && CADENCES[explanation.cadence];
    case 'modulation': {
      const relation = explanation.relation;
      if (!relation) return undefined;
      return stepCard(relation) ?? MODULATIONS[relation];
    }
    default:
      return CHORD_CARDS[explanation.kind];
  }
}

/** The chords of an example in playing order, each with its key and length in beats. */
export function exampleChords(example: CardExample): ExampleChord[] {
  return [example, ...(example.after ? [example.after] : [])].flatMap((part) => {
    const key = parseKey(part.key);
    return part.numerals
      .trim()
      .split(/\s+/)
      .map((token) => {
        const [numeral = '', beatsText] = token.split(':');
        const beats = beatsText === undefined ? EXAMPLE_BEATS_PER_BAR : Number(beatsText);
        if (!(beats > 0)) throw new RangeError(`Bad length in "${token}"`);
        return { numeral, key, chord: parseRoman(numeral, key), beats };
      });
  });
}
