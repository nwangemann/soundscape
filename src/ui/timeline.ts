// Layout and lookup for the chord timeline. No React and no DOM types, so it is unit-tested in Node.
import type { ChordEstimate, KeyEstimate, SectionEstimate } from '@/core/analysis.ts';
import type { Chord } from '@/core/chord.ts';
import type { NoteEvent } from '@/core/notes.ts';
import { chordName, noteName, numeralFlats, rootFlats, usesFlats } from '@/core/spelling.ts';
import {
  keyAt,
  tonalityOf,
  type CadenceEstimate,
  type CadenceType,
  type HarmonicFunction,
  type NumeralEstimate,
} from '@/core/harmony.ts';
import { keyLabel, keyOf, keyRelationLabel } from '@/core/explain.ts';
import { isLowConfidence } from '@/core/confidence.ts';
import { confidenceLevel, type ConfidenceLevel } from './confidence.ts';

export { chordName, usesFlats };

/** Whether chords at `time` are spelled with flats, from the key segment that holds it. */
export function flatsAt(keys: readonly KeyEstimate[] | undefined, time: number): boolean {
  const key = keys?.find((k) => k.start <= time && time < k.end) ?? keys?.at(-1);
  return usesFlats(key && { tonic: key.tonic, tonality: tonalityOf(key.mode) });
}

/**
 * A chord named as the chord editor names it at `time`: its root spelled by its numeral in the key
 * there (`rootFlats`: Eb, Ab, Bb and F# in C major), whatever its quality.
 */
export function editorChordName(
  chord: Chord | null,
  keys: readonly KeyEstimate[] | undefined,
  time: number,
): string {
  const key = keyAt(keys ?? [], time);
  const at = key && { tonic: key.tonic, tonality: tonalityOf(key.mode) };
  return chordName(chord, chord ? rootFlats(chord.root, at) : false);
}

/** The twelve roots, C first, as the chord editor offers them at `time`. */
export function editorRootNames(
  keys: readonly KeyEstimate[] | undefined,
  time: number,
): readonly string[] {
  return Array.from({ length: 12 }, (_, root) =>
    editorChordName({ root, quality: 'maj' }, keys, time),
  );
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
  /**
   * True when this block holds on the chord before it (a correction left two equal chords side
   * by side): the numeral sits on the first block of the run only.
   */
  readonly continues?: true;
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
 * with the numeral that starts at the same time beneath it. A block inside a numeral that started
 * earlier holds on that chord (`continues`). Chords are spelled with flats when the numeral's key
 * is written with flats or the numeral itself has a flat (♭VI in C is Ab); a chord with no numeral
 * (no chord, or one outside major and minor such as a diminished triad) is spelled from the key
 * at its time.
 */
export function layoutBlocks(
  chords: readonly ChordEstimate[],
  numerals: readonly NumeralEstimate[],
  length: number,
  keys?: readonly KeyEstimate[],
): ChordBlock[] {
  if (!(length > 0)) return [];
  return chords.map((c) => {
    const numeral = numerals.find((n) => Math.abs(n.start - c.start) < SAME_TIME);
    const held = numeral
      ? undefined
      : numerals.find((n) => n.start < c.start - SAME_TIME && c.start < n.end - SAME_TIME);
    const spelledBy = numeral ?? held;
    const flats = spelledBy
      ? numeralFlats(spelledBy.numeral, spelledBy.key)
      : flatsAt(keys, (c.start + c.end) / 2);
    return {
      start: c.start,
      end: c.end,
      left: c.start / length,
      width: (c.end - c.start) / length,
      name: chordName(c.chord, flats),
      ...(numeral && { numeral: numeral.numeral, function: numeral.function }),
      ...(held && { continues: true as const }),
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
  half: 'Half',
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

/** One section of the form on the timeline. `left` and `width` are shares of the whole timeline, 0–1. */
export interface SectionBand {
  readonly start: number;
  readonly end: number;
  readonly left: number;
  readonly width: number;
  readonly label: string;
  /** Which time this label is heard: 1 for its first appearance, 2 for the first repeat… */
  readonly occurrence: number;
  /** Index of the label in order of first appearance, for a colour per label. */
  readonly colour: number;
  /** "Section A, second time, 0:16 to 0:32". */
  readonly description: string;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];

/** "second", or "9th" past the words. */
function ordinal(n: number): string {
  return ORDINALS[n - 1] ?? `${n}th`;
}

/**
 * Lay the sections out along a timeline of `length` seconds, counting each label's appearances
 * and giving each label a colour index in order of first appearance. Sections past the end are
 * dropped and the last one is clipped to it.
 */
export function sectionBands(sections: readonly SectionEstimate[], length: number): SectionBand[] {
  if (!(length > 0)) return [];
  const seen = new Map<string, number>();
  const colours = new Map<string, number>();
  const bands: SectionBand[] = [];
  for (const s of sections) {
    const end = Math.min(s.end, length);
    if (!(end > s.start)) continue;
    const occurrence = (seen.get(s.label) ?? 0) + 1;
    seen.set(s.label, occurrence);
    if (!colours.has(s.label)) colours.set(s.label, colours.size);
    const repeats = sections.filter((other) => other.label === s.label).length > 1;
    bands.push({
      start: s.start,
      end,
      left: s.start / length,
      width: (end - s.start) / length,
      label: s.label,
      occurrence,
      colour: colours.get(s.label) ?? 0,
      description: `Section ${s.label}${repeats ? `, ${ordinal(occurrence)} time` : ''}, ${formatClock(s.start)} to ${formatClock(end)}`,
    });
  }
  return bands;
}

/** One key segment on the timeline. `left` and `width` are shares of the whole timeline, 0–1. */
export interface KeyBand {
  readonly start: number;
  readonly end: number;
  readonly left: number;
  readonly width: number;
  /** "G major". */
  readonly name: string;
  /** How it relates to the key before it ("dominant", "relative minor"); absent for the first. */
  readonly relation?: string;
  /** The key or key-change explanation about this segment (see `explain`): "key:0", "modulation:2". */
  readonly explanationId: string;
  /** The key is uncertain (low confidence) and not set by the listener. */
  readonly tentative: boolean;
  readonly userSet: boolean;
  /** "G major from 0:19 to 0:38, the dominant key of C major". */
  readonly description: string;
}

/** "the dominant key of C major", "a whole step up from C major", for a band's description. */
function relationPhrase(relation: string, before: string): string {
  if (relation === 'dominant' || relation === 'subdominant')
    return `the ${relation} key of ${before}`;
  if (relation.startsWith('relative') || relation.startsWith('parallel')) {
    return `the ${relation} of ${before}`;
  }
  return `a ${relation} from ${before}`;
}

/**
 * Lay the key segments out along a timeline of `length` seconds, joining a segment to the one
 * before it when both are the same key (as a corrected key can be). Each band names how its key
 * relates to the one before and which explanation is about it. Segments past the end are dropped
 * and the last one is clipped to it.
 */
export function keyBands(keys: readonly KeyEstimate[], length: number): KeyBand[] {
  if (!(length > 0)) return [];
  const runs: { segment: KeyEstimate; index: number; end: number }[] = [];
  keys.forEach((segment, index) => {
    const last = runs.at(-1);
    if (last && last.segment.tonic === segment.tonic && last.segment.mode === segment.mode) {
      last.end = Math.max(last.end, segment.end);
    } else runs.push({ segment, index, end: segment.end });
  });
  const bands: KeyBand[] = [];
  runs.forEach(({ segment, index, end: runEnd }, r) => {
    const before = runs[r - 1]?.segment;
    const start = Math.max(0, segment.start);
    const end = Math.min(runEnd, length);
    if (!(end > start)) return;
    const name = keyLabel(segment.tonic, segment.mode);
    const relation = before && keyRelationLabel(keyOf(before), keyOf(segment));
    const userSet = segment.userSet === true;
    const tentative = !userSet && isLowConfidence(segment.confidence);
    const notes = [
      before && relation && relationPhrase(relation, keyLabel(before.tonic, before.mode)),
      tentative && 'uncertain',
      userSet && 'set by you',
    ].filter((note): note is string => typeof note === 'string');
    bands.push({
      start,
      end,
      left: start / length,
      width: (end - start) / length,
      name,
      ...(relation && { relation }),
      explanationId: `${before ? 'modulation' : 'key'}:${index}`,
      tentative,
      userSet,
      description: [`${name} from ${formatClock(start)} to ${formatClock(end)}`, ...notes].join(
        ', ',
      ),
    });
  });
  return bands;
}

/** A playback time as "m:ss", e.g. "1:05"; negative or unknown times read "0:00". */
/** A bar line on the timeline: `left` is a share of the timeline, 0–1; bar 1 is the first downbeat. */
export interface BarLine {
  readonly time: number;
  readonly left: number;
  readonly number: number;
}

/** Bar lines at the downbeats that fall inside the timeline. */
export function barLines(downbeats: readonly number[] | undefined, length: number): BarLine[] {
  if (!downbeats || !(length > 0)) return [];
  return downbeats.flatMap((time, index) =>
    time >= 0 && time <= length ? [{ time, left: time / length, number: index + 1 }] : [],
  );
}

export function formatClock(seconds: number): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** One note of the melody lane. `left` and `width` are shares of the timeline, `top` of the lane. */
export interface MelodyMark {
  readonly start: number;
  readonly end: number;
  readonly left: number;
  readonly width: number;
  /** 0 for the highest note of the line, 1 for the lowest. */
  readonly top: number;
  readonly pitch: number;
  /** Note name with its octave, spelled for the key at its time: "Bb4". */
  readonly name: string;
}

export interface MelodyLayout {
  readonly notes: readonly MelodyMark[];
  /** In words, for a screen reader: "24 notes from D4 to A5". */
  readonly description: string;
}

/** A MIDI note as a name with its octave (60 is C4), with flats or sharps. */
export function pitchName(pitch: number, flats = false): string {
  return `${noteName(pitch, flats)}${Math.floor(pitch / 12) - 1}`;
}

/**
 * Lay out a melody line (notes in time order that do not overlap, from `melodyLine`) on a
 * timeline `length` seconds long, clipped to it. The lowest and highest notes span the lane's
 * height; a line on one pitch sits in the middle.
 */
export function layoutMelody(
  line: readonly NoteEvent[],
  length: number,
  keys?: readonly KeyEstimate[],
): MelodyLayout {
  const shown = line.filter((note) => note.start < length && note.end > note.start);
  if (!shown.length || !(length > 0)) return { notes: [], description: 'No melody notes found' };
  const pitches = shown.map((note) => note.pitch);
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  const notes = shown.map((note) => {
    const end = Math.min(note.end, length);
    return {
      start: note.start,
      end,
      left: note.start / length,
      width: (end - note.start) / length,
      top: high === low ? 0.5 : (high - note.pitch) / (high - low),
      pitch: note.pitch,
      name: pitchName(note.pitch, flatsAt(keys, note.start)),
    };
  });
  const range =
    low === high ? `on ${pitchName(low)}` : `from ${pitchName(low)} to ${pitchName(high)}`;
  return {
    notes,
    description: `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} ${range}`,
  };
}
