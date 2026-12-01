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
 * Cadence types found from chord pairs:
 * - authentic: V → I (or V → i);
 * - plagal: IV → I (or iv → I, iv → i);
 * - deceptive: V → vi in major, V → VI in minor.
 * Half cadences (a phrase ending on V) need phrase boundaries and are not detected yet.
 */
export type CadenceType = 'authentic' | 'plagal' | 'deceptive';

export interface CadenceEstimate {
  /** Start of the arrival chord, in seconds. */
  readonly time: number;
  readonly type: CadenceType;
  readonly from: string;
  readonly to: string;
}

function cadenceType(from: string, to: string, tonality: Tonality): CadenceType | undefined {
  const home = to === 'I' || to === 'i';
  if (from === 'V' && home) return 'authentic';
  if ((from === 'IV' || from === 'iv') && home) return 'plagal';
  if (from === 'V' && to === (tonality === 'major' ? 'vi' : 'VI')) return 'deceptive';
  return undefined;
}

/**
 * Cadences between consecutive numerals in the same key that touch in time (no "N" between).
 * Pop loops such as I–V–vi–IV report their V–vi as deceptive: the motion is the same, though
 * a listener may not hear it as a phrase ending.
 */
export function findCadences(numerals: readonly NumeralEstimate[]): CadenceEstimate[] {
  const out: CadenceEstimate[] = [];
  for (let i = 1; i < numerals.length; i++) {
    const a = numerals[i - 1];
    const b = numerals[i];
    if (!a || !b || Math.abs(a.end - b.start) > 1e-6) continue;
    if (a.key.tonic !== b.key.tonic || a.key.tonality !== b.key.tonality) continue;
    const type = cadenceType(a.numeral, b.numeral, b.key.tonality);
    if (type) out.push({ time: b.start, type, from: a.numeral, to: b.numeral });
  }
  return out;
}
