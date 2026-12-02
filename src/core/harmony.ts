import type { ChordEstimate, KeyEstimate } from './analysis.ts';
import type { Chord } from './chord.ts';
import type { Mode } from './mode.ts';
import { pitchClass } from './pitch.ts';

/** Keys as the detector reports them: major or minor. */
export type Tonality = 'major' | 'minor';

/** Major or minor for naming numerals: lydian and mixolydian read as major, the other modes as minor. */
export function tonalityOf(mode: Mode): Tonality {
  return mode === 'major' || mode === 'lydian' || mode === 'mixolydian' ? 'major' : 'minor';
}

/** A chord reduced to its triad for naming; undefined for chords outside major and minor. */
type Triad = 'maj' | 'min';

function triadOf(chord: Chord): Triad | undefined {
  switch (chord.quality) {
    case 'maj':
    case '7':
    case 'maj7':
      return 'maj';
    case 'min':
    case 'min7':
      return 'min';
    default:
      return undefined;
  }
}

/**
 * How a chord sits in its key.
 * - diatonic: built from the key's scale (in minor, the major V of harmonic minor counts too).
 * - secondary: a major chord outside the key that resolves down a fifth to a diatonic chord (V/x).
 * - borrowed: diatonic in the parallel key (modal mixture), such as iv or ♭VII in major.
 * - chromatic: anything else.
 */
export type HarmonicFunction = 'diatonic' | 'secondary' | 'borrowed' | 'chromatic';

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;

/**
 * Accidental and degree (0 = I) for each interval above the tonic. Major spells chromatic roots
 * as flats of the degree above (♭III, ♭VI, ♭VII), except the tritone (♯IV). Minor counts in the
 * natural minor scale and spells chromatic roots as sharps of the degree below, except ♭II.
 */
const SPELLING: Readonly<Record<Tonality, readonly (readonly [string, number])[]>> = {
  major: [
    ['', 0],
    ['b', 1],
    ['', 1],
    ['b', 2],
    ['', 2],
    ['', 3],
    ['#', 3],
    ['', 4],
    ['b', 5],
    ['', 5],
    ['b', 6],
    ['', 6],
  ],
  minor: [
    ['', 0],
    ['b', 1],
    ['', 1],
    ['', 2],
    ['#', 2],
    ['', 3],
    ['#', 3],
    ['', 4],
    ['', 5],
    ['#', 5],
    ['', 6],
    ['#', 6],
  ],
};

/** Major and minor triads in each tonality, as "interval:triad". */
const DIATONIC: Readonly<Record<Tonality, ReadonlySet<string>>> = {
  major: new Set(['0:maj', '2:min', '4:min', '5:maj', '7:maj', '9:min']),
  minor: new Set(['0:min', '3:maj', '5:min', '7:min', '7:maj', '8:maj', '10:maj']),
};

/** Triads borrowed from the parallel key: its diatonic chords that are not already in this key. */
const BORROWED: Readonly<Record<Tonality, ReadonlySet<string>>> = {
  major: new Set(['0:min', '3:maj', '5:min', '7:min', '8:maj', '10:maj']),
  minor: new Set(['0:maj', '2:min', '4:min', '5:maj', '9:min']),
};

export interface KeyOf {
  readonly tonic: number;
  readonly tonality: Tonality;
}

export interface Numeral {
  /** Roman numeral in the key, e.g. "IV", "bVII", "V/vi". Case gives major or minor. */
  readonly numeral: string;
  readonly function: HarmonicFunction;
}

function spell(root: number, triad: Triad, key: KeyOf): string {
  const [accidental, degree] = SPELLING[key.tonality][pitchClass(root - key.tonic)] ?? ['', 0];
  const name = NUMERALS[degree] ?? 'I';
  return accidental + (triad === 'maj' ? name : name.toLowerCase());
}

/**
 * Name a major or minor chord as a Roman numeral in a key. `next`, the chord that follows, is
 * what tells a secondary dominant (resolving down a fifth to a diatonic chord) from a borrowed or
 * chromatic one. Returns undefined for chords outside major and minor.
 */
export function romanNumeral(chord: Chord, key: KeyOf, next?: Chord): Numeral | undefined {
  const triad = triadOf(chord);
  if (triad === undefined) return undefined;
  const interval = pitchClass(chord.root - key.tonic);
  const id = `${interval}:${triad}`;
  if (DIATONIC[key.tonality].has(id)) {
    return { numeral: spell(chord.root, triad, key), function: 'diatonic' };
  }
  const nextTriad = next && triadOf(next);
  if (
    triad === 'maj' &&
    next !== undefined &&
    nextTriad !== undefined &&
    pitchClass(next.root - chord.root) === 5 &&
    DIATONIC[key.tonality].has(`${pitchClass(next.root - key.tonic)}:${nextTriad}`) &&
    pitchClass(next.root - key.tonic) !== 0
  ) {
    return { numeral: `V/${spell(next.root, nextTriad, key)}`, function: 'secondary' };
  }
  return {
    numeral: spell(chord.root, triad, key),
    function: BORROWED[key.tonality].has(id) ? 'borrowed' : 'chromatic',
  };
}

/** A chord with its numeral in the key it falls in. */
export interface NumeralEstimate extends Numeral {
  readonly start: number;
  readonly end: number;
  readonly chord: Chord;
  readonly key: KeyOf;
}

/**
 * The key segment that holds `time`; before the first segment the first, after or between
 * segments the last.
 */
export function keyAt(keys: readonly KeyEstimate[], time: number): KeyEstimate | undefined {
  return (
    keys.find((k) => k.start <= time && time < k.end) ??
    (time < (keys[0]?.start ?? 0) ? keys[0] : keys.at(-1))
  );
}

/**
 * Name every chord in the key segment that holds its midpoint. "N" stretches and chords outside
 * major and minor get no numeral; the next chord for secondary dominants skips "N".
 */
export function labelNumerals(
  chords: readonly ChordEstimate[],
  keys: readonly KeyEstimate[],
): NumeralEstimate[] {
  const keyOfAt = (time: number): KeyOf | undefined => {
    const segment = keyAt(keys, time);
    return segment && { tonic: segment.tonic, tonality: tonalityOf(segment.mode) };
  };
  const sounding = chords.filter((c): c is ChordEstimate & { chord: Chord } => c.chord !== null);
  const out: NumeralEstimate[] = [];
  sounding.forEach((c, i) => {
    const key = keyOfAt((c.start + c.end) / 2);
    if (key === undefined) return;
    const numeral = romanNumeral(c.chord, key, sounding[i + 1]?.chord);
    if (numeral) out.push({ start: c.start, end: c.end, chord: c.chord, key, ...numeral });
  });
  return out;
}

/**
 * Cadence types:
 * - authentic: V → I (or V → i), anywhere in a phrase;
 * - plagal: IV → I (or iv → I, iv → i), and deceptive: V → vi in major, V → VI in minor. Inside a
 *   short repeating chord loop (I–V–vi–IV, i–IV) these motions are part of the pattern, so there
 *   they count only when they end a phrase;
 * - half: a phrase that ends on V.
 */
export type CadenceType = 'authentic' | 'plagal' | 'deceptive' | 'half';

export interface CadenceEstimate {
  /** Start of the arrival chord, in seconds. */
  readonly time: number;
  readonly type: CadenceType;
  readonly from: string;
  readonly to: string;
}

/**
 * A phrase-final chord ends within `PHRASE_TOLERANCE` seconds of the phrase end; a V–I change
 * within `PHRASE_LEAD` of it counts as the resolution ending the phrase (see `phraseFinals`).
 */
export const PHRASE_TOLERANCE = 1.5;
export const PHRASE_LEAD = 0.75;

/** Loops of up to this many chords are vamps, whose plagal and deceptive motions need a phrase end. */
export const MAX_LOOP = 4;

function pairType(from: string, to: string, tonality: Tonality): CadenceType | undefined {
  const home = to === 'I' || to === 'i';
  if (from === 'V' && home) return 'authentic';
  if ((from === 'IV' || from === 'iv') && home) return 'plagal';
  if (from === 'V' && to === (tonality === 'major' ? 'vi' : 'VI')) return 'deceptive';
  return undefined;
}

const isHome = (n: NumeralEstimate) => n.numeral === 'I' || n.numeral === 'i';

/**
 * Indices of the phrase-final numerals. For each phrase end, the numeral whose end lies nearest to
 * it, within `PHRASE_TOLERANCE`. Unless the ends are `exact`, a V answered by the home chord
 * starting within `PHRASE_LEAD` of the phrase end gives way to the home chord: detected section
 * boundaries miss by a beat or two either way, and at a V–I change the resolution is the safer
 * reading.
 */
export function phraseFinals(
  numerals: readonly NumeralEstimate[],
  phraseEnds: readonly number[],
  exact = false,
): Set<number> {
  const out = new Set<number>();
  for (const end of phraseEnds) {
    let best = -1;
    numerals.forEach((n, i) => {
      const distance = Math.abs(n.end - end);
      if (distance > PHRASE_TOLERANCE) return;
      const current = numerals[best];
      if (!current || distance < Math.abs(current.end - end)) best = i;
    });
    const n = numerals[best];
    const next = numerals[best + 1];
    if (
      !exact &&
      n?.numeral === 'V' &&
      next &&
      isHome(next) &&
      Math.abs(n.end - next.start) < 1e-6 &&
      Math.abs(next.start - end) <= PHRASE_LEAD
    ) {
      best++;
    }
    if (best >= 0) out.add(best);
  }
  return out;
}

/** Consecutive numerals with the same name and key, touching in time, joined into one. */
export function joinRepeats(numerals: readonly NumeralEstimate[]): NumeralEstimate[] {
  const out: NumeralEstimate[] = [];
  for (const n of numerals) {
    const last = out.at(-1);
    if (
      last &&
      last.numeral === n.numeral &&
      last.key.tonic === n.key.tonic &&
      last.key.tonality === n.key.tonality &&
      Math.abs(last.end - n.start) < 1e-6
    ) {
      out[out.length - 1] = { ...last, end: n.end };
    } else out.push(n);
  }
  return out;
}

/**
 * Whether the motion from numeral `i - 1` to `i` sits in a short loop: with repeats joined, both
 * chords fall in a stretch that plays a cycle of 2 to `MAX_LOOP` chords at least twice in a row.
 * Chords are compared by root and quality, so a key change misplaced inside the loop does not
 * hide it.
 */
export function inLoop(numerals: readonly NumeralEstimate[], i: number): boolean {
  const names: string[] = [];
  let at = -1;
  numerals.forEach((n, j) => {
    const name = `${n.chord.root}:${triadOf(n.chord) ?? n.chord.quality}`;
    if (names.at(-1) !== name) names.push(name);
    if (j === i - 1) at = names.length - 1;
  });
  if (at < 0) return false;
  for (let p = 2; p <= MAX_LOOP; p++) {
    // Runs of j where names[j] repeats p chords later; a run of p or more covers two cycles,
    // from its first j to its last j + p.
    let run = 0;
    for (let j = 0; j + p <= names.length; j++) {
      if (j + p < names.length && names[j] === names[j + p]) {
        run++;
        continue;
      }
      const first = j - run;
      if (run >= p && first <= at && at + 1 <= j - 1 + p) return true;
      run = 0;
    }
  }
  return false;
}

/**
 * Cadences between consecutive numerals in the same key that touch in time (no "N" between, and
 * repeats of one chord joined), read
 * against the phrase ends (in practice the ends of the detected sections; none means one phrase
 * ending with the last chord; `exact` for phrase ends known exactly, such as a ground truth's, see
 * `phraseFinals`). A motion from a phrase-final chord into the next phrase is not a
 * cadence: the phrase has already closed there, on a half cadence if that chord is V.
 */
export function findCadences(
  given: readonly NumeralEstimate[],
  phraseEnds: readonly number[] = [],
  { exact = false }: { readonly exact?: boolean } = {},
): CadenceEstimate[] {
  const numerals = joinRepeats(given);
  const ends = phraseEnds.length > 0 ? phraseEnds : numerals.slice(-1).map((n) => n.end);
  const finals = phraseFinals(numerals, ends, exact);
  const out: CadenceEstimate[] = [];
  for (let i = 1; i < numerals.length; i++) {
    const a = numerals[i - 1];
    const b = numerals[i];
    if (!a || !b || Math.abs(a.end - b.start) > 1e-6) continue;
    if (a.key.tonic !== b.key.tonic || a.key.tonality !== b.key.tonality) continue;
    if (b.numeral === 'V' && finals.has(i)) {
      out.push({ time: b.start, type: 'half', from: a.numeral, to: b.numeral });
      continue;
    }
    if (finals.has(i - 1)) continue;
    const type = pairType(a.numeral, b.numeral, b.key.tonality);
    if (!type) continue;
    if (type !== 'authentic' && !finals.has(i) && inLoop(numerals, i)) continue;
    out.push({ time: b.start, type, from: a.numeral, to: b.numeral });
  }
  return out;
}

/** The phrase ends an analysis offers: the ends of its sections. */
export const phraseEndsOf = (sections: readonly { readonly end: number }[] | undefined) =>
  (sections ?? []).map((s) => s.end);
