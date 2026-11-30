import { chordLabel } from '../core/chord.ts';
import { romanNumeral, tonalityOf } from '../core/harmony.ts';
import { keyName, parseKey } from '../core/mode.ts';
import type { GroundTruth, TimedChord, TimedKey } from '../testset/score.ts';
import { parseHarte } from './guitarset.ts';

/** One Free Music Archive recording in the evaluation set, with what CC BY asks us to credit. */
export interface FmaTrack {
  /** File-name stem for the audio, label and truth files, e.g. "pipe-choir-sonzis-fm". */
  readonly id: string;
  readonly artist: string;
  readonly title: string;
  readonly album: string;
  /** Genre the set is broken down by, e.g. "indie-rock". */
  readonly style: string;
  /** The track's FMA page, where its licence was checked. */
  readonly page: string;
  /** The MP3 the page offers for download. */
  readonly file: string;
  /** Size of that MP3 in bytes, as offered when the track was chosen. */
  readonly bytes: number;
  readonly licence: string;
}

/**
 * Hand-written labels for one recording, kept short enough to write by ear. Times are seconds
 * from the start of the audio. A key or chord lasts until the next one starts, the last until
 * `end`.
 */
export interface FmaLabels {
  readonly id: string;
  /** Who wrote the labels; empty until someone has. */
  readonly labelledBy: string;
  /** Beats per minute, or null if not labelled (tempo is then not scored). */
  readonly bpm: number | null;
  readonly beatsPerBar: number;
  /** Tapped beat times; leave empty to score tempo without beats. */
  readonly beats: readonly number[];
  /** Key changes, e.g. { "start": 0, "key": "E minor" }. */
  readonly keys: readonly { readonly start: number; readonly key: string }[];
  /** Chord changes as Harte labels, e.g. { "start": 12.4, "chord": "A:min" }; "N" for no chord. */
  readonly chords: readonly { readonly start: number; readonly chord: string }[];
  /** When the music stops, or null for the end of the audio. */
  readonly end: number | null;
  readonly notes: string;
}

/** An empty label file for a track, ready to fill in. */
export function emptyLabels(id: string): FmaLabels {
  return {
    id,
    labelledBy: '',
    bpm: null,
    beatsPerBar: 4,
    beats: [],
    keys: [],
    chords: [],
    end: null,
    notes: '',
  };
}

/** Whether a label file has been filled in far enough to score: a key and some chords. */
export function isLabelled(labels: FmaLabels): boolean {
  return labels.keys.length > 0 && labels.chords.length > 0;
}

/** Pair each change with the time the next one starts, the last with `end`. */
function spans<T extends { readonly start: number }>(items: readonly T[], end: number) {
  const sorted = items.toSorted((a, b) => a.start - b.start);
  return sorted.map((item, i) => ({ item, start: item.start, end: sorted[i + 1]?.start ?? end }));
}

/**
 * Convert one track's labels into ground truth. Numerals are named by the analysis's own rules,
 * as for GuitarSet. Downbeats are every `beatsPerBar`-th tapped beat from the first.
 */
export function fmaTruth(track: FmaTrack, labels: FmaLabels, duration: number): GroundTruth {
  const end = labels.end ?? duration;
  const keys: TimedKey[] = spans(labels.keys, end).map(({ item, start, end: stop }) => {
    const key = parseKey(item.key);
    return { start, end: stop, name: keyName(key), ...key };
  });
  const sounding = spans(labels.chords, end).flatMap(({ item, start, end: stop }) => {
    const chord = parseHarte(item.chord);
    return chord ? [{ start, end: stop, chord }] : [];
  });
  const chords: TimedChord[] = sounding.map((c, i) => {
    const key = keys.find((k) => k.start <= c.start && c.start < k.end) ?? keys[0];
    const numeral =
      key &&
      romanNumeral(
        c.chord,
        { tonic: key.tonic, tonality: tonalityOf(key.mode) },
        sounding[i + 1]?.chord,
      );
    return {
      start: c.start,
      end: c.end,
      label: chordLabel(c.chord),
      root: c.chord.root,
      quality: c.chord.quality,
      numeral: numeral?.numeral ?? '',
      key: key?.name ?? '',
    };
  });
  const beats = labels.beats.toSorted((a, b) => a - b);
  return {
    id: track.id,
    title: `${track.artist} – ${track.title}`,
    style: track.style,
    bpm: labels.bpm ?? 0,
    beatsPerBar: labels.beatsPerBar,
    beatAudible: labels.bpm !== null,
    duration,
    beats,
    downbeats: beats.filter((_, i) => i % labels.beatsPerBar === 0),
    keys,
    chords,
  };
}
