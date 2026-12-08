import { analyze, analyzeScore, type Analysis, type Audio } from '../core/analysis.ts';
import { readMidi } from '../core/midi.ts';
import { readMxl } from '../core/mxl.ts';
import { readMusicXml } from '../core/musicxml.ts';
import { arrange } from '../testset/arrange.ts';
import { midiFromArrangement } from '../testset/midi.ts';
import { musicXmlFromArrangement } from '../testset/musicxml.ts';
import { PIECES } from '../testset/pieces.ts';
import { writeZip } from '../testset/zip.ts';
import { LEAD_IN_SECONDS } from '../testset/score.ts';
import { findCadences, labelNumerals } from '../core/harmony.ts';
import type { GroundTruth } from '../testset/score.ts';
import { referenceCadences, referenceNumerals } from './metrics.ts';

/**
 * Something the harness can score. Only the oracle looks at the ground truth. Async for paths
 * that unpack a file first (`mxl`).
 */
export type Analyzer = (audio: Audio, truth: GroundTruth) => Analysis | Promise<Analysis>;

/** The synthetic piece's arrangement as an uncompressed MusicXML score in its meter. */
function pieceMusicXml(truth: GroundTruth, analyzer: string, repeats = false): string {
  const piece = PIECES.find((p) => p.id === truth.id);
  if (!piece) {
    throw new Error(`The ${analyzer} analyzer needs a synthetic test piece, not ${truth.id}`);
  }
  return musicXmlFromArrangement(
    arrange(piece, truth),
    piece.bpm,
    piece.beatsPerBar,
    LEAD_IN_SECONDS,
    { repeats, ...(piece.subdivision && { subdivision: piece.subdivision }) },
  );
}

/** A MusicXML score zipped as notation programs save `.mxl`: mimetype stored, container, score. */
function zipMxl(xml: string): Promise<Uint8Array> {
  const container =
    '<?xml version="1.0" encoding="UTF-8"?><container><rootfiles>' +
    '<rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>' +
    '</rootfiles></container>';
  return writeZip([
    { name: 'mimetype', data: 'application/vnd.recordare.musicxml', method: 'store' },
    { name: 'META-INF/container.xml', data: container },
    { name: 'score.musicxml', data: xml },
  ]);
}

export const ANALYZERS = {
  /** The real analysis in `src/core`. */
  core: (audio) => analyze(audio),

  /**
   * The MIDI path: the synthetic piece's notes written as a MIDI file in its meter (starting on
   * its first beat, without the lead-in), read back and analysed from the notes; times are moved back by
   * the lead-in to match the ground truth. Synthetic pieces only.
   */
  midi: (_audio, truth) => {
    const piece = PIECES.find((p) => p.id === truth.id);
    if (!piece) throw new Error(`The midi analyzer needs a synthetic test piece, not ${truth.id}`);
    const bytes = midiFromArrangement(
      arrange(piece, truth),
      piece.bpm,
      LEAD_IN_SECONDS,
      piece.beatsPerBar,
      piece.subdivision,
    );
    return shiftAnalysis(analyzeScore(readMidi(bytes)), LEAD_IN_SECONDS);
  },

  /**
   * The MusicXML path, as `midi` but written as an uncompressed MusicXML score in the piece's
   * meter (notes across bar lines tied, drums as an unpitched part). Synthetic pieces only.
   */
  musicxml: (_audio, truth) =>
    shiftAnalysis(analyzeScore(readMusicXml(pieceMusicXml(truth, 'musicxml'))), LEAD_IN_SECONDS),

  /**
   * The compressed MusicXML path: the `musicxml` score zipped as an `.mxl` and read back through
   * the zip reader. Must score exactly as `musicxml`. Synthetic pieces only.
   */
  mxl: async (_audio, truth) => {
    const bytes = await zipMxl(pieceMusicXml(truth, 'mxl'));
    return shiftAnalysis(analyzeScore(await readMxl(bytes)), LEAD_IN_SECONDS);
  },

  /**
   * MusicXML with repeats: the `musicxml` score with passages that come straight back written
   * once between repeat barlines (first and second endings where only the last bar changes), so
   * the reader has to expand them. Must score exactly as `musicxml`. Synthetic pieces only.
   */
  repeats: (_audio, truth) =>
    shiftAnalysis(
      analyzeScore(readMusicXml(pieceMusicXml(truth, 'repeats', true))),
      LEAD_IN_SECONDS,
    ),

  /** Copies the ground truth, so it must score 100%: a check on the harness itself. */
  oracle: (_audio, truth) => ({
    keys: truth.keys.map(({ start, end, tonic, mode }) => ({ start, end, tonic, mode })),
    chords: truth.chords.map(({ start, end, root, quality }) => ({
      start,
      end,
      chord: { root, quality },
    })),
    numerals: referenceNumerals(truth),
    cadences: referenceCadences(truth),
    tempo: truth.bpm,
    beats: truth.beats,
    downbeats: truth.downbeats,
    beatsPerBar: truth.beatsPerBar,
    ...(truth.sections && { sections: truth.sections }),
  }),

  /** The real analysis with a bar every 4th beat from the first: the floor for downbeats and meter. */
  bars44: (audio) => {
    const analysis = analyze(audio);
    const beats = analysis.beats ?? [];
    return { ...analysis, downbeats: beats.filter((_, i) => i % 4 === 0), beatsPerBar: 4 };
  },

  /** Always C major, a C chord and 120 BPM: the floor any detector has to beat. */
  constant: (audio) => {
    const end = audio.samples.length / audio.sampleRate;
    const keys = [{ start: 0, end, tonic: 0, mode: 'major' }] as const;
    const chords = [{ start: 0, end, chord: { root: 0, quality: 'maj' } }] as const;
    const numerals = labelNumerals(chords, keys);
    return { keys, chords, numerals, cadences: findCadences(numerals), tempo: 120 };
  },
} satisfies Record<string, Analyzer>;

/** Every time in an analysis moved `seconds` later. */
export function shiftAnalysis(analysis: Analysis, seconds: number): Analysis {
  const span = <T extends { start: number; end: number }>(list: readonly T[]) =>
    list.map((x) => ({ ...x, start: x.start + seconds, end: x.end + seconds }));
  const { keys, chords, numerals, sections, cadences, beats, downbeats } = analysis;
  return {
    ...analysis,
    ...(keys && { keys: span(keys) }),
    ...(chords && { chords: span(chords) }),
    ...(numerals && { numerals: span(numerals) }),
    ...(sections && { sections: span(sections) }),
    ...(cadences && { cadences: cadences.map((c) => ({ ...c, time: c.time + seconds })) }),
    ...(beats && { beats: beats.map((b) => b + seconds) }),
    ...(downbeats && { downbeats: downbeats.map((b) => b + seconds) }),
  };
}

export type AnalyzerName = keyof typeof ANALYZERS;
