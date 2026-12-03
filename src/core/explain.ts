import type { Analysis, ChordEstimate, KeyEstimate } from './analysis.ts';
import { chordPitchClasses, type Chord } from './chord.ts';
import { isLowConfidence } from './confidence.ts';
import {
  keyAt,
  tonalityOf,
  type CadenceEstimate,
  type CadenceType,
  type KeyOf,
  type NumeralEstimate,
  type Tonality,
} from './harmony.ts';
import { modeScale, type Mode } from './mode.ts';
import { pitchClass } from './pitch.ts';
import {
  chordName,
  degreeName,
  noteName,
  numeralFlats,
  spellAbove,
  usesFlats,
} from './spelling.ts';

/**
 * What an explanation is about:
 * - key: the home key of a key segment; modulation: a change of key;
 * - mode: a chord that comes from the key's own mode (♭VII in mixolydian), which the major/minor
 *   numerals would call borrowed or chromatic;
 * - borrowed, secondary, chromatic: a chord with that harmonic function (see `romanNumeral`);
 * - cadence: an authentic, plagal, deceptive or half cadence.
 */
export type ExplanationKind =
  'key' | 'modulation' | 'mode' | 'borrowed' | 'secondary' | 'chromatic' | 'cadence';

/**
 * Why an explanation may be wrong: the key under it is uncertain, or one of its chords is. A
 * low-confidence key comes first, since numerals and functions are counted from it.
 */
export type Tentative = 'key' | 'chord';

/** One place in the recording an explanation is about. */
export interface ExplanationSpan {
  /** Seconds: the chord (or, for a cadence, both chords; for a key, its segment). */
  readonly start: number;
  readonly end: number;
  /** Index in `analysis.chords` of the first chord in the span; absent for a key with no chords. */
  readonly chordIndex?: number;
  /** Set when this place rests on an uncertain key or chord (see ADR 0013). */
  readonly tentative?: Tentative;
}

export interface Explanation {
  /** Stable for the same finding, for React keys: "borrowed:0:major:iv". */
  readonly id: string;
  readonly kind: ExplanationKind;
  /** A few words, such as "iv borrowed from C minor". */
  readonly title: string;
  /** Two or three plain sentences; a last sentence says so when it is tentative. */
  readonly text: string;
  /** Every place it applies, in time order; the first is the one to show. */
  readonly at: readonly ExplanationSpan[];
  /** Set when every place is tentative: the reason of the first. */
  readonly tentative?: Tentative;
  readonly cadence?: CadenceType;
  readonly numeral?: string;
  /** For a modulation: how the new key relates to the one before (see `keyRelation`). */
  readonly relation?: KeyRelation;
}

const SAME_TIME = 1e-6;
const KIND_ORDER: readonly ExplanationKind[] = [
  'key',
  'modulation',
  'mode',
  'borrowed',
  'secondary',
  'chromatic',
  'cadence',
];

const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
const NATURAL_MINOR = [0, 2, 3, 5, 7, 8, 10] as const;

/** Degree (0 = I) and offset above the tonic of the note that sets each mode apart. */
const MODE_NOTE: Readonly<Record<Mode, readonly [number, number] | undefined>> = {
  major: undefined,
  minor: undefined,
  dorian: [5, 9],
  phrygian: [1, 1],
  lydian: [3, 6],
  mixolydian: [6, 10],
  locrian: [4, 6],
};

const MODE_WORDS: Readonly<Record<Mode, string>> = {
  major: '',
  minor: '',
  dorian: 'a minor scale with a raised sixth ({n}), which brightens it',
  phrygian: 'a minor scale with a lowered second ({n}), dark and tense',
  lydian: 'a major scale with a raised fourth ({n}), bright and floating',
  mixolydian: 'a major scale with a lowered seventh ({n}), relaxed and bluesy',
  locrian: 'a scale with a lowered second and fifth ({n}); its home chord is diminished',
};

const TENTATIVE_WORDS: Readonly<Record<Tentative, string>> = {
  key: 'Tentative: the key is uncertain, and this reading is counted from it.',
  chord: 'Tentative: a chord here is uncertain, so check it by ear.',
};

const fill = (text: string, values: Readonly<Record<string, string>>) =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? '');

export const keyOf = (segment: KeyEstimate): KeyOf => ({
  tonic: segment.tonic,
  tonality: tonalityOf(segment.mode),
});

/** "C major", "Bb minor", "D dorian": spelled as the key is written. */
export function keyLabel(tonic: number, mode: Mode): string {
  return `${noteName(tonic, usesFlats({ tonic, tonality: tonalityOf(mode) }))} ${mode}`;
}

const keyId = (key: KeyOf) => `${key.tonic}:${key.tonality}`;
const tonalityLabel = (key: KeyOf) => keyLabel(key.tonic, key.tonality);
const other = (tonality: Tonality): Tonality => (tonality === 'major' ? 'minor' : 'major');
const parallelLabel = (key: KeyOf) => keyLabel(key.tonic, other(key.tonality));

/** A numeral's chord as the explanation names it: Ab for ♭VI in C. */
const nameOf = (n: NumeralEstimate) => chordName(n.chord, numeralFlats(n.numeral, n.key));

/** The triad a numeral was named from (sevenths reduce to it). */
function triadTones(chord: Chord): number[] {
  const minor = chord.quality === 'min' || chord.quality === 'min7';
  return chordPitchClasses({ root: chord.root, quality: minor ? 'min' : 'maj' });
}

function scaleOf(key: KeyOf): Set<number> {
  const steps = key.tonality === 'major' ? MAJOR : NATURAL_MINOR;
  const tones = steps.map((step) => pitchClass(key.tonic + step));
  // Minor keys raise the seventh for their major V, so the leading tone counts as in the key.
  if (key.tonality === 'minor') tones.push(pitchClass(key.tonic + 11));
  return new Set(tones);
}

/** A chord's notes that are not in a key, spelled from the chord's root: "F#" for D major in C. */
function outsideNotes(n: NumeralEstimate): string[] {
  const scale = scaleOf(n.key);
  const root = noteName(n.chord.root, numeralFlats(n.numeral, n.key));
  return triadTones(n.chord)
    .map((pc, i) => ({ pc, name: spellAbove(root, i * 2, pc) }))
    .filter(({ pc }) => !scale.has(pc))
    .map(({ name }) => name);
}

/** "A", "A and B", "A, B and C". */
function list(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** "0:05": where a modulation happens, in the text. */
function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

interface Finding {
  readonly id: string;
  readonly kind: ExplanationKind;
  readonly title: string;
  /** The text without the tentative sentence. */
  readonly text: (count: number) => string;
  readonly span: ExplanationSpan;
  readonly cadence?: CadenceType;
  readonly numeral?: string;
  readonly relation?: KeyRelation;
}

/** The key's text: home, scale, and what the mode adds. */
function keyText(segment: KeyEstimate): { title: string; text: string } {
  const key = keyOf(segment);
  const name = keyLabel(segment.tonic, segment.mode);
  const tonic = degreeName(key, 0, key.tonic);
  const fifth = degreeName(key, 4, key.tonic + 7);
  const leading = degreeName(key, 6, key.tonic + 11);
  const modeNote = MODE_NOTE[segment.mode];
  if (modeNote) {
    const [degree, offset] = modeNote;
    const n = degreeName(key, degree, key.tonic + offset);
    return {
      title: `Key: ${name}`,
      text: `${name} is home: ${fill(MODE_WORDS[segment.mode], { n })}. ${tonic} is where the music comes to rest, and chords that use ${n} give the mode its colour.`,
    };
  }
  if (key.tonality === 'major') {
    return {
      title: `Key: ${name}`,
      text: `${name} is home. Most chords come from the ${name} scale: ${tonic} (I) is where phrases come to rest, and ${fifth} (V) pulls back towards it.`,
    };
  }
  return {
    title: `Key: ${name}`,
    text: `${name} is home. Most chords come from the ${name} scale, and ${tonic}m (i) is where phrases come to rest. Minor keys often raise the seventh to ${leading}, which makes V major (${fifth}) for a stronger pull home.`,
  };
}

/**
 * The key that fits almost as well, with how it relates: "G minor (the relative minor, with the
 * same notes)". Undefined when the segment names no rival.
 */
export function rivalKeyNote(segment: KeyEstimate): string | undefined {
  const { rival } = segment;
  if (!rival) return undefined;
  const from = keyOf(segment);
  const to: KeyOf = { tonic: rival.tonic, tonality: tonalityOf(rival.mode) };
  const step = pitchClass(to.tonic - from.tonic);
  let how: string | undefined;
  if (step === 0 && to.tonality !== from.tonality)
    how = `the parallel ${to.tonality}, on the same home note`;
  else if (step === 9 && to.tonality === 'minor' && from.tonality === 'major')
    how = 'the relative minor, with the same notes';
  else if (step === 3 && to.tonality === 'major' && from.tonality === 'minor')
    how = 'the relative major, with the same notes';
  else if (to.tonality === from.tonality && step === 7) how = 'a fifth above';
  else if (to.tonality === from.tonality && step === 5) how = 'a fifth below';
  const name = keyLabel(rival.tonic, rival.mode);
  return how ? `${name} (${how})` : name;
}

/**
 * How a new key relates to the one before it, by the step between the home notes and the two
 * tonalities (modes read as major or minor). Closest first: same home note, same notes, a fifth
 * apart, a step apart; anything else is distant.
 */
export type KeyRelation =
  | 'parallel'
  | 'relative'
  | 'dominant'
  | 'subdominant'
  | 'half step up'
  | 'whole step up'
  | 'half step down'
  | 'whole step down'
  | 'distant';

export function keyRelation(from: KeyOf, to: KeyOf): KeyRelation {
  const step = pitchClass(to.tonic - from.tonic);
  if (step === 0) return 'parallel';
  if (to.tonality === 'minor' && from.tonality === 'major' && step === 9) return 'relative';
  if (to.tonality === 'major' && from.tonality === 'minor' && step === 3) return 'relative';
  if (to.tonality !== from.tonality) return 'distant';
  const SAME_TONALITY: Partial<Record<number, KeyRelation>> = {
    7: 'dominant',
    5: 'subdominant',
    1: 'half step up',
    2: 'whole step up',
    11: 'half step down',
    10: 'whole step down',
  };
  return SAME_TONALITY[step] ?? 'distant';
}

/**
 * A few words naming the relation for a label: "dominant", "relative minor", "parallel major",
 * "whole step up", "distant key".
 */
export function keyRelationLabel(from: KeyOf, to: KeyOf): string {
  const kind = keyRelation(from, to);
  switch (kind) {
    case 'parallel':
    case 'relative':
      return `${kind} ${to.tonality}`;
    case 'distant':
      return 'distant key';
    default:
      return kind;
  }
}

/** How a new key relates to the one before it, in a sentence. */
function relation(from: KeyOf, to: KeyOf): string {
  const before = tonalityLabel(from);
  switch (keyRelation(from, to)) {
    case 'parallel':
      return `the parallel ${to.tonality} of ${before}: same home note, other scale`;
    case 'relative':
      return `the relative ${to.tonality} of ${before}: the same notes, centred on a new home`;
    case 'dominant':
      return `the dominant key, a fifth above ${before}, a close and bright move`;
    case 'subdominant':
      return `the subdominant key, a fifth below ${before}, a close and relaxed move`;
    case 'half step up':
      return `a half step up from ${before}, a lift that raises the energy`;
    case 'whole step up':
      return `a whole step up from ${before}, a lift that raises the energy`;
    case 'half step down':
      return `a half step down from ${before}, a drop that lowers the energy`;
    case 'whole step down':
      return `a whole step down from ${before}, a drop that lowers the energy`;
    case 'distant':
      return `a more distant key from ${before}, a bigger change of colour`;
  }
}

function modulationText(previous: KeyEstimate, segment: KeyEstimate) {
  const name = keyLabel(segment.tonic, segment.mode);
  return {
    title: `Key change to ${name}`,
    text: `At ${clock(segment.start)} the music moves to ${name}, ${relation(keyOf(previous), keyOf(segment))}. From here the numerals are counted in ${name}.`,
  };
}

/** A chord that belongs to a modal key's own scale (♭VII in mixolydian), or undefined. */
function modeText(n: NumeralEstimate, segment: KeyEstimate) {
  const modeNote = MODE_NOTE[segment.mode];
  if (!modeNote) return undefined;
  const scale = new Set(modeScale(segment.mode).map((step) => pitchClass(segment.tonic + step)));
  if (!triadTones(n.chord).every((pc) => scale.has(pc))) return undefined;
  const name = keyLabel(segment.tonic, segment.mode);
  const [degree, offset] = modeNote;
  const note = degreeName(n.key, degree, segment.tonic + offset);
  return {
    title: `${n.numeral} belongs to ${name}`,
    text: `${n.numeral} (${nameOf(n)}) is part of ${name}'s own scale, not borrowed: it uses ${note}, the note that sets ${segment.mode} apart from plain ${n.key.tonality}. Chords like this are what make the mode sound the way it does.`,
  };
}

/** Colour sentences for common borrowed chords, by "interval:triad" in each tonality. */
function borrowedColour(n: NumeralEstimate, last: boolean): string {
  const id = `${pitchClass(n.chord.root - n.key.tonic)}:${n.chord.quality === 'min' || n.chord.quality === 'min7' ? 'min' : 'maj'}`;
  const deg = (degree: number, offset: number) => degreeName(n.key, degree, n.key.tonic + offset);
  if (n.key.tonality === 'major') {
    switch (id) {
      case '5:min':
        return `Its ${deg(5, 8)} sinks a half step to ${deg(4, 7)}: a wistful, bittersweet sound, often on the way back to I.`;
      case '10:maj':
        return `It brings in the lowered seventh (${deg(6, 10)}); bVII–I reaches home without a leading tone, a sound common in rock.`;
      case '8:maj':
        return `It brings in the lowered sixth (${deg(5, 8)}) for a darker, more dramatic turn; bVI–bVII–I is a classic rock and film ending.`;
      case '3:maj':
        return `It brings in the minor third (${deg(2, 3)}), a bold, bluesy shade of the home key.`;
      case '0:min':
        return 'The home chord turned minor: a sudden shadow over home.';
      case '7:min':
        return 'A dominant without its leading tone, so it pulls home only gently.';
      default:
        return 'It darkens the sound for a moment.';
    }
  }
  switch (id) {
    case '0:maj':
      return last
        ? 'Ending a minor piece on the major home chord is called a Picardy third: a bright, resolved last word.'
        : 'A major home chord in a minor key brightens it for a moment.';
    case '5:maj':
      return `Its raised sixth (${deg(5, 9)}) brightens the minor key: the colour of the dorian mode.`;
    case '2:min':
      return `The raised sixth (${deg(5, 9)}) makes ii minor instead of diminished, a softer approach to V.`;
    default:
      return 'It brightens the sound for a moment.';
  }
}

function borrowedText(n: NumeralEstimate, last: boolean) {
  const parallel = parallelLabel(n.key);
  return {
    title: `${n.numeral} borrowed from ${parallel}`,
    text: `${n.numeral} (${nameOf(n)}) borrows from the parallel ${other(n.key.tonality)}, ${parallel}: it belongs to that scale, not to ${tonalityLabel(n.key)}. ${borrowedColour(n, last)}`,
  };
}

function secondaryText(n: NumeralEstimate, next: NumeralEstimate | undefined) {
  const target = n.numeral.slice(n.numeral.indexOf('/') + 1);
  const targetRoot = next?.chord.root ?? pitchClass(n.chord.root + 5);
  const targetName = next ? nameOf(next) : noteName(targetRoot, usesFlats(n.key));
  const targetKey: KeyOf = { tonic: targetRoot, tonality: 'major' };
  const leading = degreeName(targetKey, 6, targetRoot + 11);
  const home = degreeName(targetKey, 0, targetRoot);
  const extra =
    target === 'V' ? ' V/V is the most common secondary dominant: it pushes harder towards V.' : '';
  return {
    title: `${n.numeral}: a dominant pointing at ${target}`,
    text: `${n.numeral} (${nameOf(n)}): a dominant pointing at ${target} (${targetName}), which follows it. Its third, ${leading}, is not in ${tonalityLabel(n.key)} and leans up a half step to ${home}, so for a moment ${targetName} sounds like home.${extra}`,
  };
}

function chromaticText(n: NumeralEstimate, next: NumeralEstimate | undefined) {
  const outside = outsideNotes(n);
  if (n.numeral === 'bII') {
    const n2 = degreeName(n.key, 1, n.key.tonic + 1);
    const home = degreeName(n.key, 0, n.key.tonic);
    const after =
      next?.numeral === 'I' || next?.numeral === 'i'
        ? `Here it falls straight back to the home chord: ${n2} sinking a half step to ${home} is the dark sound of the phrygian mode.`
        : `It usually leads to V, where ${n2} falls to the leading tone, a darkened, dramatic approach to home.`;
    return {
      title: 'bII: the Neapolitan chord',
      text: `bII (${nameOf(n)}) is the Neapolitan chord: a major chord on the lowered second (${n2}). ${after}`,
    };
  }
  return {
    title: `${n.numeral}: a chromatic chord`,
    text: `${n.numeral} (${nameOf(n)}) is chromatic: it uses ${list(outside)}, outside ${tonalityLabel(n.key)}, and it is neither borrowed from ${parallelLabel(n.key)} nor a dominant of the chord after it. Chromatic chords add surprise and colour.`,
  };
}

const CADENCE_TITLES: Readonly<Record<CadenceType, string>> = {
  authentic: 'Authentic cadence',
  plagal: 'Plagal cadence',
  deceptive: 'Deceptive cadence',
  half: 'Half cadence',
};

function cadenceText(c: CadenceEstimate, from: NumeralEstimate, to: NumeralEstimate) {
  const motion = `${c.from} to ${c.to} (${nameOf(from)} to ${nameOf(to)})`;
  const key = to.key;
  let text: string;
  switch (c.type) {
    case 'authentic':
      text = `${motion}: the strongest way to end a phrase. The leading tone (${degreeName(key, 6, key.tonic + 11)}) rises to the home note (${degreeName(key, 0, key.tonic)}) and the bass falls a fifth, so the music sounds finished, like a full stop.`;
      break;
    case 'plagal':
      text = `${motion}: a gentle close with no leading tone, the "Amen" at the end of hymns. It confirms home rather than arriving there.${c.from === 'iv' ? ' The minor iv makes the arrival wistful.' : ''}`;
      break;
    case 'deceptive':
      text = `${motion}: V promises the home chord, but the music steps to ${c.to} instead. The surprise avoids the full stop and keeps the phrase going.`;
      break;
    case 'half':
      text = `${motion}: the phrase stops on V instead of home, like a comma or a question. It sounds open and leans toward the next phrase to resolve it.`;
      break;
  }
  return { title: `${CADENCE_TITLES[c.type]}: ${c.from}–${c.to}`, text };
}

/**
 * Plain-language explanations of an analysis, from templates and rules: the key and any change of
 * key, borrowed chords, secondary dominants, chromatic chords, chords from a modal key's own
 * scale, and cadences. They are worked out from the numerals and cadences in the analysis, so
 * they follow a chord correction (`reharmonize`) like the numerals do.
 *
 * The same finding (the same numeral in the same key, or the same cadence) is one explanation
 * with every place it applies. An explanation is tentative when every place rests on a
 * low-confidence key or chord. Keys and key changes come first, then the rest in order of first
 * appearance.
 */
export function explain(analysis: Analysis): Explanation[] {
  const keys = analysis.keys ?? [];
  const chords = analysis.chords ?? [];
  const numerals = analysis.numerals ?? [];
  const findings: Finding[] = [];

  const chordIndexAt = (start: number) =>
    chords.findIndex((c) => Math.abs(c.start - start) < SAME_TIME);
  const chordAt = (start: number): ChordEstimate | undefined => chords[chordIndexAt(start)];
  const keyTentative = (time: number) => isLowConfidence(keyAt(keys, time)?.confidence);
  /** The reason a place is tentative: its key first, then any of its chords. */
  const tentativeFor = (time: number, ...starts: number[]): Tentative | undefined => {
    if (keyTentative(time)) return 'key';
    return starts.some((s) => isLowConfidence(chordAt(s)?.confidence)) ? 'chord' : undefined;
  };
  const spanOf = (start: number, end: number, tentative: Tentative | undefined) => {
    const index = chordIndexAt(start);
    return {
      start,
      end,
      ...(index >= 0 && { chordIndex: index }),
      ...(tentative && { tentative }),
    };
  };

  keys.forEach((segment, i) => {
    // A corrected key can equal the one before it; that is no change of key.
    const before = keys[i - 1];
    if (before && before.tonic === segment.tonic && before.mode === segment.mode) return;
    const first = chords.findIndex(
      (c) => c.chord !== null && c.start >= segment.start - SAME_TIME && c.start < segment.end,
    );
    const previous = keys[i - 1];
    const words = previous === undefined ? keyText(segment) : modulationText(previous, segment);
    const tentative = isLowConfidence(segment.confidence) ? ('key' as const) : undefined;
    const rival = tentative && rivalKeyNote(segment);
    const text = rival ? `${words.text} ${rival} fits almost as well.` : words.text;
    findings.push({
      id: `${previous === undefined ? 'key' : 'modulation'}:${i}`,
      kind: previous === undefined ? 'key' : 'modulation',
      title: words.title,
      text: () => text,
      span: {
        start: segment.start,
        end: segment.end,
        ...(first >= 0 && { chordIndex: first }),
        ...(tentative && { tentative }),
      },
      ...(previous && { relation: keyRelation(keyOf(previous), keyOf(segment)) }),
    });
  });

  numerals.forEach((n, i) => {
    if (n.function === 'diatonic') return;
    const middle = (n.start + n.end) / 2;
    const segment = keyAt(keys, middle);
    const next = numerals[i + 1];
    const modal = segment && n.function !== 'secondary' ? modeText(n, segment) : undefined;
    let words: { title: string; text: string };
    let kind: ExplanationKind;
    let tentative = tentativeFor(middle, n.start);
    if (modal) {
      kind = 'mode';
      words = modal;
    } else if (n.function === 'borrowed') {
      kind = 'borrowed';
      words = borrowedText(n, i === numerals.length - 1);
    } else if (n.function === 'secondary') {
      kind = 'secondary';
      words = secondaryText(n, next);
      tentative = tentativeFor(middle, n.start, ...(next ? [next.start] : []));
    } else {
      kind = 'chromatic';
      words = chromaticText(n, next);
    }
    findings.push({
      id: `${kind}:${keyId(n.key)}:${n.numeral}`,
      kind,
      title: words.title,
      text: () => words.text,
      span: spanOf(n.start, n.end, tentative),
      numeral: n.numeral,
    });
  });

  for (const cadence of analysis.cadences ?? []) {
    const index = numerals.findIndex((n) => Math.abs(n.start - cadence.time) < SAME_TIME);
    const to = numerals[index];
    const from = numerals[index - 1];
    if (!to || !from) continue;
    const words = cadenceText(cadence, from, to);
    findings.push({
      id: `cadence:${keyId(to.key)}:${cadence.type}:${cadence.from}-${cadence.to}`,
      kind: 'cadence',
      title: words.title,
      text: () => words.text,
      span: spanOf(from.start, to.end, tentativeFor(to.start, from.start, to.start)),
      cadence: cadence.type,
    });
  }

  const groups = new Map<string, Finding[]>();
  for (const finding of findings) {
    const group = groups.get(finding.id);
    if (group) group.push(finding);
    else groups.set(finding.id, [finding]);
  }

  const out: Explanation[] = [...groups.values()].map((group) => {
    const [first] = group as [Finding, ...Finding[]];
    const at = group.map((f) => f.span).toSorted((a, b) => a.start - b.start);
    const tentative = at.every((s) => s.tentative) ? at[0]?.tentative : undefined;
    const text = first.text(at.length);
    return {
      id: first.id,
      kind: first.kind,
      title: first.title,
      text: tentative ? `${text} ${TENTATIVE_WORDS[tentative]}` : text,
      at,
      ...(tentative && { tentative }),
      ...(first.cadence && { cadence: first.cadence }),
      ...(first.numeral && { numeral: first.numeral }),
      ...(first.relation && { relation: first.relation }),
    };
  });
  const rank = (e: Explanation) => (e.kind === 'key' || e.kind === 'modulation' ? 0 : 1);
  return out.toSorted(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.at[0]?.start ?? 0) - (b.at[0]?.start ?? 0) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );
}
