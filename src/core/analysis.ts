import type { Chord } from './chord.ts';
import { chromagram, type Chromagram } from './chroma.ts';
import { trackChords } from './chords.ts';
import { findDownbeats, type Bars } from './downbeat.ts';
import {
  findCadences,
  labelNumerals,
  phraseEndsOf,
  type CadenceEstimate,
  type NumeralEstimate,
} from './harmony.ts';
import { estimateTempo, tempoFromBeats, trackBeats } from './beat.ts';
import { refineKeysWithChords, trackKeys } from './key.ts';
import { downsample } from './dsp.ts';
import { onsetEnvelope } from './onset.ts';
import { correctBeatPhase } from './phase.ts';
import { correctCompoundBeat } from './compound.ts';
import { noteChromagram, type Score } from './notes.ts';
import { findSections, snapToDownbeats } from './sections.ts';
import type { Mode } from './mode.ts';

/** A stretch of audio in one key. A single global key is one segment covering the whole file. */
export interface KeyEstimate {
  readonly start: number;
  readonly end: number;
  readonly tonic: number;
  readonly mode: Mode;
  /**
   * How clearly this key beat its closest rivals, 0–1 (see `refineKeysWithChords`). Absent when the
   * detector does not measure it.
   */
  readonly confidence?: number;
  /**
   * The closest rival: the neighbour key (relative, a fifth either way, parallel) that scored
   * next best. Absent when the detector does not compare keys.
   */
  readonly rival?: { readonly tonic: number; readonly mode: Mode };
  /** True when the listener set this key by hand (see `correctKey`). */
  readonly userSet?: true;
}

/** One part of the form: a stretch with a label shared by the parts that repeat the same music. */
export interface SectionEstimate {
  readonly start: number;
  readonly end: number;
  /** "A", "B"… in order of first appearance, or a name such as "chorus". */
  readonly label: string;
}

/** A stretch of audio holding one chord; `chord: null` means no chord ("N"). */
export interface ChordEstimate {
  readonly start: number;
  readonly end: number;
  readonly chord: Chord | null;
  /**
   * How clearly this chord beat the next-best label in its beats, 0–1 (see `trackChords`). Absent
   * when the detector does not measure it.
   */
  readonly confidence?: number;
  /** True when the listener set this chord by hand (see `correctChord`); its confidence is then 1. */
  readonly userSet?: boolean;
}

/**
 * What the analysis reports for one recording. Each part is optional, so a detector can be built
 * and measured on its own; the evaluation shows a missing part as not measured.
 */
/** How the beat divides: in two or in three. */
export type Feel = 'simple' | 'compound';

export interface Analysis {
  readonly keys?: readonly KeyEstimate[];
  readonly chords?: readonly ChordEstimate[];
  /** Each chord as a Roman numeral in its key, with its harmonic function. */
  readonly numerals?: readonly NumeralEstimate[];
  readonly cadences?: readonly CadenceEstimate[];
  /** Beats per minute. */
  readonly tempo?: number;
  /** Beat times in seconds. */
  readonly beats?: readonly number[];
  /** Bar starts in seconds: a subset of `beats`. */
  readonly downbeats?: readonly number[];
  /** Beats in a bar: 3 or 4 when detected. */
  readonly beatsPerBar?: number;
  /** How sure the bar placement is, 0–1. */
  readonly barConfidence?: number;
  /** The listener set the bars or rescaled the beat (see `correctBars`, `rescaleBeats`). */
  readonly barsUserSet?: true;
  /**
   * How the beat divides: in two (`simple`) or in three (`compound`: 12/8, 6/8, a triplet or
   * shuffle feel, beats counted as dotted notes). From the onsets for audio (ADR 0028), from the
   * time signatures for a score; absent when there are too few beats to tell.
   */
  readonly feel?: Feel;
  /** The listener set the feel (see `correctFeel`). */
  readonly feelUserSet?: true;
  /** The form: sections in time order, labelled so repeats share a label. */
  readonly sections?: readonly SectionEstimate[];
}

/** Mono audio at its sample rate. */
export interface Audio {
  readonly samples: Float32Array;
  readonly sampleRate: number;
}

/** The steps of `analyze()`, in the order they run. */
export const ANALYSIS_STAGES = [
  'chroma',
  'onsets',
  'beats',
  'chords',
  'keys',
  'harmony',
  'sections',
] as const;
export type AnalysisStage = (typeof ANALYSIS_STAGES)[number];

/** Reported after each stage of `analyze()` ends; `fraction` is the share of stages done, 0–1. */
export interface AnalysisProgress {
  readonly stage: AnalysisStage;
  readonly fraction: number;
}

export interface AnalyzeOptions {
  readonly onProgress?: (progress: AnalysisProgress) => void;
}

/** Analyse a recording: key, chords with Roman numerals and cadences, tempo and beats, and the form. */
export function analyze(input: Audio, options: AnalyzeOptions = {}): Analysis {
  const report = reporter(options);
  // Every step works at the analysis rate; bringing the audio down once makes theirs a no-op.
  const audio = downsample(input);
  const chroma = chromagram(audio);
  report('chroma');
  const onsets = onsetEnvelope(audio);
  report('onsets');
  const rough = estimateTempo(onsets);
  // The tracker follows the strongest onsets, which can be the "and"; the harmony picks the phase.
  // A compound beat read as two in its place is then put back together from its accents.
  const phased =
    rough === undefined ? [] : correctBeatPhase(audio, trackBeats(onsets, rough)).beats;
  const compound = correctCompoundBeat(onsets, phased);
  const beats = compound.beats;
  const tempo = tempoFromBeats(beats) ?? rough;
  report('beats');
  const feel: Feel | undefined = compound.tested
    ? compound.compound
      ? 'compound'
      : 'simple'
    : undefined;
  return { ...analyzeChroma(chroma, beats, tempo, report), ...(feel && { feel }) };
}

/**
 * Analyse a score read from a MIDI or MusicXML file (see `readMidi`, `readMusicXml`): the same
 * chords, keys, harmony and sections as `analyze()`, from a chromagram of the notes and the file's
 * own beats and tempo, so nothing is guessed from sound. Bars and the feel come from the file's
 * time signatures (confidence 1); a file without them gets bars found as for audio, and no feel.
 */
export function analyzeScore(score: Score, options: AnalyzeOptions = {}): Analysis {
  const report = reporter(options);
  const chroma = noteChromagram(score.notes, score.duration);
  report('chroma');
  const beats = score.beats;
  report('beats');
  const bars: Bars | undefined =
    score.downbeats && score.downbeats.length > 0 && score.beatsPerBar !== undefined
      ? { downbeats: [...score.downbeats], beatsPerBar: score.beatsPerBar, confidence: 1 }
      : undefined;
  const analysis = analyzeChroma(chroma, beats, tempoFromBeats(beats), report, bars);
  return score.compound === undefined
    ? analysis
    : { ...analysis, feel: score.compound ? 'compound' : 'simple' };
}

function reporter(options: AnalyzeOptions) {
  return (stage: AnalysisStage) =>
    options.onProgress?.({
      stage,
      fraction: (ANALYSIS_STAGES.indexOf(stage) + 1) / ANALYSIS_STAGES.length,
    });
}

/**
 * Chords, bars, keys, numerals and cadences, and sections from a chromagram and beats. Bars are
 * `known` (from a score) or found from the chroma and chords (see `findDownbeats`).
 */
function analyzeChroma(
  chroma: Chromagram,
  beats: readonly number[],
  tempo: number | undefined,
  report: (stage: AnalysisStage) => void,
  known?: Bars,
): Analysis {
  const chords = trackChords(chroma, beats);
  // Bars take milliseconds, so they share the chords' progress stage.
  const bars = tempo === undefined ? undefined : (known ?? findDownbeats(chroma, beats, chords));
  report('chords');
  const keys = refineKeysWithChords(trackKeys(chroma), chroma, chords);
  report('keys');
  const numerals = labelNumerals(chords, keys);
  report('harmony');
  const found = findSections(chroma, beats);
  // Section boundaries move to the nearest bar line within half a bar.
  const sections = bars
    ? snapToDownbeats(found, bars.downbeats, medianGap(bars.downbeats) / 2)
    : found;
  // Cadences read phrase position from the sections.
  const cadences = findCadences(numerals, phraseEndsOf(sections));
  report('sections');
  return {
    keys,
    chords,
    numerals,
    cadences,
    sections,
    ...(tempo !== undefined && { tempo, beats }),
    ...(bars && {
      downbeats: bars.downbeats,
      beatsPerBar: bars.beatsPerBar,
      barConfidence: bars.confidence,
    }),
  };
}

/** The median gap between successive times; 0 with fewer than two. */
function medianGap(times: readonly number[]): number {
  const gaps = times.slice(1).map((t, i) => t - (times[i] ?? t));
  if (gaps.length === 0) return 0;
  const sorted = gaps.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
