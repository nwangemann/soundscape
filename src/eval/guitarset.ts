import { CHORD_INTERVALS, chordLabel, type Chord, type ChordQuality } from '../core/chord.ts';
import { romanNumeral, tonalityOf } from '../core/harmony.ts';
import { keyName, MODES, type Mode } from '../core/mode.ts';
import { parsePitchClass } from '../core/pitch.ts';
import type { GroundTruth, TimedChord } from '../testset/score.ts';

/** The parts of a JAMS file (the annotation format GuitarSet uses) that the conversion reads. */
export interface Jams {
  readonly file_metadata: { readonly title: string; readonly duration: number };
  readonly annotations: readonly {
    readonly namespace: string;
    readonly data: readonly {
      readonly time: number;
      readonly duration: number;
      readonly value: unknown;
    }[];
  }[];
}

/** GuitarSet's style codes in its file names ("00_BN1-129-Eb_comp"). */
const STYLES: Readonly<Record<string, string>> = {
  BN: 'bossa-nova',
  Funk: 'funk',
  Jazz: 'jazz',
  Rock: 'rock',
  SS: 'singer-songwriter',
};

/** Parse a Harte label such as "D#:maj" or "A#:7" into a chord; "N" is null. */
export function parseHarte(label: string): Chord | null {
  if (label === 'N') return null;
  const [root = '', quality = 'maj'] = label.split('/')[0]?.split(':') ?? [];
  if (!(quality in CHORD_INTERVALS))
    throw new RangeError(`Unsupported chord quality in "${label}"`);
  return { root: parsePitchClass(root), quality: quality as ChordQuality };
}

function parseKeyMode(value: string): { tonic: number; mode: Mode } {
  const [tonic = '', mode = ''] = value.split(':');
  const found = MODES.find((m) => m === mode);
  if (found === undefined) throw new RangeError(`Unknown mode in key "${value}"`);
  return { tonic: parsePitchClass(tonic), mode: found };
}

/**
 * Convert one GuitarSet JAMS file into ground truth. Chords come from the first chord annotation,
 * the lead sheet the player was given ("instructed"); the second, transcribed from the playing,
 * is full of suspensions and added notes outside the major/minor vocabulary. Numerals are named
 * by the analysis's own rules, since GuitarSet writes none.
 */
export function guitarSetTruth(jams: Jams): GroundTruth {
  const id = jams.file_metadata.title;
  const duration = jams.file_metadata.duration;
  const find = (namespace: string) => jams.annotations.filter((a) => a.namespace === namespace);
  const chordData = find('chord')[0]?.data ?? [];
  const keyData = find('key_mode')[0]?.data ?? [];
  const beatData = find('beat_position')[0]?.data ?? [];
  const bpm = Number(find('tempo')[0]?.data[0]?.value);

  const keys = keyData.map((k) => {
    const key = parseKeyMode(String(k.value));
    return { start: k.time, end: k.time + k.duration, name: keyName(key), ...key };
  });
  const sounding = chordData.flatMap((c) => {
    const chord = parseHarte(String(c.value));
    return chord ? [{ start: c.time, end: c.time + c.duration, chord }] : [];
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
  const beats = beatData.map((b) => b.time);
  const positions = beatData.map((b) => (b.value as { position?: number }).position);
  const numBeats = (beatData[0]?.value as { num_beats?: number } | undefined)?.num_beats ?? 4;
  const code = /^\d+_([A-Za-z]+)\d/.exec(id)?.[1] ?? '';

  return {
    id,
    title: id,
    style: STYLES[code] ?? 'other',
    bpm,
    beatsPerBar: numBeats,
    beatAudible: true,
    duration,
    beats,
    downbeats: beats.filter((_, i) => positions[i] === 1),
    keys,
    chords,
  };
}
