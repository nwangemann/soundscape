import { chordLabel, type ChordQuality } from '../core/chord.ts';
import { parseKey, type Mode } from '../core/mode.ts';
import { parseRoman } from '../core/roman.ts';

export type Style =
  | 'common-practice'
  | 'secondary-dominants'
  | 'pop'
  | 'modal'
  | 'modulation'
  | 'form';

/** How the chords are played: held, re-struck on every beat, or broken into notes on each subdivision. */
export type Texture = 'block' | 'pulse' | 'arpeggio';

/** A run of chords in one key, optionally one part of the piece's form. */
export interface Section {
  /** Key as written, e.g. "Bb major" or "D dorian". */
  readonly key: string;
  /**
   * The part of the form this run is ("verse", "chorus"…). Runs with the same label are the same
   * music. A piece whose runs carry labels gets timed sections in its ground truth.
   */
  readonly label?: string;
  /** Space-separated Roman numerals, each optionally ":beats" (default one bar), e.g. "I vi ii:2 V7:2". */
  readonly chords: string;
  readonly repeat?: number;
}

/** One test piece: a progression written as data, rendered to audio by the synth. */
export interface Piece {
  readonly id: string;
  readonly title: string;
  readonly style: Style;
  readonly bpm: number;
  readonly beatsPerBar: number;
  /**
   * Notes per beat in the arpeggio and the hi-hat: 2 for simple metres (default), 3 for compound
   * ones such as 12/8, whose beat (`bpm`, `beatsPerBar`) is the dotted quarter.
   */
  readonly subdivision?: 2 | 3;
  readonly texture: Texture;
  readonly drums: boolean;
  readonly sections: readonly Section[];
}

export interface TimedKey {
  readonly start: number;
  readonly end: number;
  /** The key as the piece writes it ("Bb major"). */
  readonly name: string;
  readonly tonic: number;
  readonly mode: Mode;
}

/** One part of the form, e.g. the first verse. */
export interface TimedSection {
  readonly start: number;
  readonly end: number;
  readonly label: string;
}

export interface TimedChord {
  readonly start: number;
  readonly end: number;
  /** Harte label ("D:7"), the form chord evaluation compares. */
  readonly label: string;
  readonly root: number;
  readonly quality: ChordQuality;
  /** Roman numeral as written, read in `key`. */
  readonly numeral: string;
  readonly key: string;
}

/**
 * Answers for one recording: exact for a rendered piece, hand-annotated for a real one. Times are
 * in seconds from the start of the audio.
 */
export interface GroundTruth {
  readonly id: string;
  readonly title: string;
  /** A synthetic piece's `Style`, or a real recording's genre, e.g. "bossa-nova". */
  readonly style: string;
  readonly bpm: number;
  readonly beatsPerBar: number;
  /**
   * Whether the beat can be heard: false for held chords without drums, where the only onsets are
   * chord changes once a bar, so no listener or detector could know the tempo. Tempo and beats
   * are not scored on such pieces.
   */
  readonly beatAudible: boolean;
  /**
   * How the beat divides: `compound` for a piece in 12/8 and the like (`subdivision: 3`), else
   * `simple`. Absent for real recordings, which carry no such label.
   */
  readonly feel?: 'simple' | 'compound';
  readonly duration: number;
  readonly beats: readonly number[];
  readonly downbeats: readonly number[];
  readonly keys: readonly TimedKey[];
  readonly chords: readonly TimedChord[];
  /** The form, for pieces annotated with it; absent otherwise. */
  readonly sections?: readonly TimedSection[];
  /**
   * Where phrases end, in seconds: the end of each pass through each written run of chords.
   * Absent for recordings annotated without them.
   */
  readonly phrases?: readonly number[];
}

/** Silence before the first chord, so detectors cannot assume the music starts at zero. */
export const LEAD_IN_SECONDS = 0.5;
/** Room after the last chord for its release to ring out. */
export const TAIL_SECONDS = 1.5;

/** Expand a piece into timed keys, chords and beats. */
export function expandPiece(piece: Piece): GroundTruth {
  const beatSeconds = 60 / piece.bpm;
  const keys: TimedKey[] = [];
  const chords: TimedChord[] = [];
  const sections: TimedSection[] = [];
  const phrases: number[] = [];
  let beat = 0;

  for (const section of piece.sections) {
    const key = parseKey(section.key);
    const sectionStart = LEAD_IN_SECONDS + beat * beatSeconds;
    for (let r = 0; r < (section.repeat ?? 1); r++) {
      for (const token of section.chords.trim().split(/\s+/)) {
        const [numeral = '', beatsText] = token.split(':');
        const beats = beatsText === undefined ? piece.beatsPerBar : Number(beatsText);
        if (!(beats > 0)) throw new RangeError(`Bad length in "${token}" (${piece.id})`);
        const chord = parseRoman(numeral, key);
        const start = LEAD_IN_SECONDS + beat * beatSeconds;
        beat += beats;
        chords.push({
          start,
          end: LEAD_IN_SECONDS + beat * beatSeconds,
          label: chordLabel(chord),
          root: chord.root,
          quality: chord.quality,
          numeral,
          key: section.key,
        });
      }
      phrases.push(LEAD_IN_SECONDS + beat * beatSeconds);
    }
    const end = LEAD_IN_SECONDS + beat * beatSeconds;
    if (section.label !== undefined) sections.push({ start: sectionStart, end, label: section.label });
    const previous = keys.at(-1);
    if (previous && previous.tonic === key.tonic && previous.mode === key.mode) {
      keys[keys.length - 1] = { ...previous, end };
    } else {
      keys.push({ start: sectionStart, end, name: section.key, ...key });
    }
  }

  const beats = Array.from({ length: Math.ceil(beat) }, (_, i) => LEAD_IN_SECONDS + i * beatSeconds);
  return {
    id: piece.id,
    title: piece.title,
    style: piece.style,
    bpm: piece.bpm,
    beatsPerBar: piece.beatsPerBar,
    beatAudible: piece.texture !== 'block' || piece.drums,
    feel: piece.subdivision === 3 ? 'compound' : 'simple',
    duration: LEAD_IN_SECONDS + beat * beatSeconds + TAIL_SECONDS,
    beats,
    downbeats: beats.filter((_, i) => i % piece.beatsPerBar === 0),
    keys,
    chords,
    ...(sections.length > 0 && { sections }),
    phrases,
  };
}
