// Layout and lookup for the chord timeline. No React and no DOM types, so it is unit-tested in Node.
import type { ChordEstimate, KeyEstimate } from '@/core/analysis.ts';
import type { Chord, ChordQuality } from '@/core/chord.ts';
import {
  tonalityOf,
  type CadenceEstimate,
  type CadenceType,
  type HarmonicFunction,
  type KeyOf,
  type NumeralEstimate,
} from '@/core/harmony.ts';
import { confidenceLevel, type ConfidenceLevel } from './confidence.ts';

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** Lead-sheet suffixes: "C", "Cm", "C7", "Cmaj7", "Cm7", "C°", "C°7", "Cø7", "C+", "Csus4". */
const SUFFIX: Readonly<Record<ChordQuality, string>> = {
  maj: '',
  min: 'm',
  dim: '°',
  aug: '+',
  sus2: 'sus2',
  sus4: 'sus4',
  '7': '7',
  maj7: 'maj7',
  min7: 'm7',
  dim7: '°7',
  hdim7: 'ø7',
};

// Keys written with flats: F, Bb, Eb, Ab, Db, Gb major and their relative minors.
const FLAT_MAJOR_TONICS = new Set([5, 10, 3, 8, 1, 6]);

/** Whether a key is written with flats, so its chords are too (Bb, not A#, in F major). */
export function usesFlats(key: KeyOf | undefined): boolean {
  if (!key) return false;
  const relativeMajor = key.tonality === 'major' ? key.tonic : (key.tonic + 3) % 12;
  return FLAT_MAJOR_TONICS.has(relativeMajor);
}

/** Whether chords at `time` are spelled with flats, from the key segment that holds it. */
export function flatsAt(keys: readonly KeyEstimate[] | undefined, time: number): boolean {
  const key = keys?.find((k) => k.start <= time && time < k.end) ?? keys?.at(-1);
  return usesFlats(key && { tonic: key.tonic, tonality: tonalityOf(key.mode) });
}

/** A chord as a lead sheet writes it, e.g. "Am", "D7", "Bbmaj7"; "N.C." for no chord. */
export function chordName(chord: Chord | null, flats = false): string {
  if (!chord) return 'N.C.';
  const names = flats ? FLATS : SHARPS;
  return `${names[((chord.root % 12) + 12) % 12]}${SUFFIX[chord.quality]}`;
}

/** A stable string for a chord, for React keys: "7:maj", or "N" for no chord. */
export function chordLabelKey(chord: Chord | null): string {
  return chord ? `${chord.root}:${chord.quality}` : 'N';
}

/** One chord on the timeline. `left` and `width` are shares of the whole timeline, 0–1. */
export interface ChordBlock {
  readonly start: number;
  readonly end: number;
  readonly left: number;
  readonly width: number;
  readonly name: string;
  /** Roman numeral in its key; absent for "N.C." and chords outside major and minor. */
  readonly numeral?: string;
  readonly function?: HarmonicFunction;
  /** The chord's confidence, 0–1, and its level; absent when the analysis gave none. */
  readonly confidence?: number;
  readonly level?: ConfidenceLevel;
  /** True when the listener set this chord by hand. */
  readonly userSet?: true;
}

/** The timeline's length: the audio's duration, or the last chord's end when that is later or the duration is unknown. */
export function timelineLength(
  chords: readonly ChordEstimate[],
  duration: number | undefined,
): number {
  const last = chords.at(-1)?.end ?? 0;
  return duration !== undefined && Number.isFinite(duration) && duration > last ? duration : last;
}

const SAME_TIME = 1e-6;

/**
 * Lay the chords out along a timeline of `length` seconds, each block as wide as its chord lasts,
 * with the numeral that starts at the same time beneath it. Chords are spelled with flats when the
 * numeral's key is written with flats.
 */
export function layoutBlocks(
  chords: readonly ChordEstimate[],
  numerals: readonly NumeralEstimate[],
  length: number,
): ChordBlock[] {
  if (!(length > 0)) return [];
  return chords.map((c) => {
    const numeral = numerals.find((n) => Math.abs(n.start - c.start) < SAME_TIME);
    return {
      start: c.start,
      end: c.end,
      left: c.start / length,
      width: (c.end - c.start) / length,
      name: chordName(c.chord, usesFlats(numeral?.key)),
      ...(numeral && { numeral: numeral.numeral, function: numeral.function }),
      ...withLevel(c.confidence),
      ...(c.userSet && { userSet: true as const }),
    };
  });
}

/** A confidence with its level, or nothing when there is no confidence. */
function withLevel(confidence: number | undefined) {
  const level = confidenceLevel(confidence);
  return confidence !== undefined && level ? { confidence, level } : {};
}

/**
 * Index of the block sounding at `time` (start inclusive, end exclusive), or -1 between or
 * outside the blocks. Blocks are in time order, so this is a binary search.
 */
export function blockIndexAt(blocks: readonly { start: number; end: number }[], time: number) {
  let low = 0;
  let high = blocks.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const block = blocks[mid];
    if (!block) break;
    if (time < block.start) high = mid - 1;
    else if (time >= block.end) low = mid + 1;
    else return mid;
  }
  return -1;
}

/**
 * Where focus goes in the chord list on a key press, for one tab stop with arrow keys:
 * Left/Right step, Home/End jump to the ends. Undefined for other keys.
 */
export function focusMove(key: string, index: number, count: number): number | undefined {
  if (count === 0) return undefined;
  switch (key) {
    case 'ArrowLeft':
      return Math.max(index - 1, 0);
    case 'ArrowRight':
      return Math.min(index + 1, count - 1);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return undefined;
  }
}

/** A cadence at the start of its arrival chord. */
export interface CadenceMark {
  readonly time: number;
  /** Share of the timeline, 0–1. */
  readonly left: number;
  readonly type: CadenceType;
  /** "Authentic cadence, V to I". */
  readonly label: string;
}

const CADENCE_NAMES: Readonly<Record<CadenceType, string>> = {
  authentic: 'Authentic',
  plagal: 'Plagal',
  deceptive: 'Deceptive',
};

export function cadenceMarks(cadences: readonly CadenceEstimate[], length: number): CadenceMark[] {
  if (!(length > 0)) return [];
  return cadences.map((c) => ({
    time: c.time,
    left: c.time / length,
    type: c.type,
    label: `${CADENCE_NAMES[c.type]} cadence, ${c.from} to ${c.to}`,
  }));
}

/** A playback time as "m:ss", e.g. "1:05"; negative or unknown times read "0:00". */
export function formatClock(seconds: number): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
