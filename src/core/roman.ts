import type { Chord, ChordQuality } from './chord.ts';
import { modeScale, type Key } from './mode.ts';
import { pitchClass } from './pitch.ts';

const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'] as const;

const PATTERN =
  /^([b#♭♯]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(°|o|ø|\+)?(maj7|7|sus4|sus2)?$/;

/**
 * Resolve a Roman numeral to a chord in a key.
 *
 * - The degree is counted in the key's own scale: in A minor "VI" is F, in G mixolydian "VII" is F.
 *   A leading "b" or "#" moves the root a semitone ("bVII" in E major is D).
 * - Case sets the triad (upper major, lower minor); suffixes "°"/"o" (diminished), "ø" (half-diminished),
 *   "+" (augmented), "7", "maj7", "sus4" and "sus2" change it. "V7" is a dominant seventh, "ii7" a minor seventh.
 * - In minor, a diminished chord on vii ("vii°", "vii°7", "viiø7") uses the raised leading tone, as textbooks write it.
 * - "X/Y" is a secondary chord: X is read in the major key of Y's root ("V7/V" in C is D7).
 */
export function parseRoman(numeral: string, key: Key): Chord {
  const slash = numeral.indexOf('/');
  if (slash >= 0) {
    const target = parseRoman(numeral.slice(slash + 1), key);
    return parseRoman(numeral.slice(0, slash), { tonic: target.root, mode: 'major' });
  }

  const match = PATTERN.exec(numeral.trim());
  const [, accidental = '', degreeText = '', modifier = '', extension = ''] = match ?? [];
  if (match === null) throw new RangeError(`Not a Roman numeral: "${numeral}"`);

  const upper = degreeText === degreeText.toUpperCase();
  const degree = NUMERALS.indexOf(degreeText.toLowerCase() as (typeof NUMERALS)[number]);
  const quality = qualityOf(upper, modifier, extension, numeral);

  let root = key.tonic + (modeScale(key.mode)[degree] ?? 0);
  if (accidental === 'b' || accidental === '♭') root -= 1;
  if (accidental === '#' || accidental === '♯') root += 1;
  const diminished = quality === 'dim' || quality === 'dim7' || quality === 'hdim7';
  if (key.mode === 'minor' && degree === 6 && diminished && accidental === '') root += 1;

  return { root: pitchClass(root), quality };
}

function qualityOf(
  upper: boolean,
  modifier: string,
  extension: string,
  numeral: string,
): ChordQuality {
  const fail = (): never => {
    throw new RangeError(`Unsupported chord in Roman numeral "${numeral}"`);
  };
  if (modifier === '°' || modifier === 'o') {
    if (upper) return fail();
    if (extension === '') return 'dim';
    return extension === '7' ? 'dim7' : fail();
  }
  if (modifier === 'ø') {
    if (upper || (extension !== '' && extension !== '7')) return fail();
    return 'hdim7';
  }
  if (modifier === '+') return upper && extension === '' ? 'aug' : fail();
  switch (extension) {
    case '':
      return upper ? 'maj' : 'min';
    case '7':
      return upper ? '7' : 'min7';
    case 'maj7':
      return upper ? 'maj7' : fail();
    case 'sus4':
      return upper ? 'sus4' : fail();
    case 'sus2':
      return upper ? 'sus2' : fail();
    default:
      return fail();
  }
}
