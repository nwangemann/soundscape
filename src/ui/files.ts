// Plain-words checks and messages for the upload screen. No React and no DOM types, so the rules
// are unit-tested in Node.
import { ANALYSIS_STAGES, type AnalysisStage } from '@/core/analysis.ts';
import type { ProgressStage } from '@/worker/client.ts';
import type { ScoreFormat } from '@/worker/protocol.ts';

/** What the upload screen needs to know about a chosen file. A `File` fits this shape. */
export interface FileInfo {
  readonly name: string;
  readonly type: string;
  readonly size: number;
}

/** Extensions of formats at least one major browser can decode. */
const AUDIO_EXTENSIONS = new Set([
  'aac',
  'aif',
  'aifc',
  'aiff',
  'caf',
  'flac',
  'm4a',
  'mp3',
  'mp4',
  'oga',
  'ogg',
  'opus',
  'wav',
  'wave',
  'weba',
  'webm',
]);

const MIDI_EXTENSIONS = new Set(['mid', 'midi']);
/** `.xml` too: older notation programs (Finale, Sibelius) export MusicXML under it. */
const MUSICXML_EXTENSIONS = new Set(['musicxml', 'xml']);
const MUSICXML_TYPE = 'application/vnd.recordare.musicxml+xml';
/** Compressed MusicXML, a zip archive, not read yet. */
const MXL_TYPE = 'application/vnd.recordare.musicxml';

/**
 * Which score format a file is, by its MIME type or extension: a Standard MIDI File or
 * uncompressed MusicXML. `undefined` for anything else, audio included.
 */
export function scoreFormat(file: Pick<FileInfo, 'name' | 'type'>): ScoreFormat | undefined {
  const ext = extension(file.name);
  if (file.type === 'audio/midi' || file.type === 'audio/x-midi' || MIDI_EXTENSIONS.has(ext)) {
    return 'midi';
  }
  if (file.type === MUSICXML_TYPE || MUSICXML_EXTENSIONS.has(ext)) return 'musicxml';
  return undefined;
}

const FORMAT_NAMES: Record<ScoreFormat, string> = { midi: 'a MIDI', musicxml: 'a MusicXML' };

function extension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/**
 * Why a file cannot be analysed before even trying to decode it, or `undefined` when it might
 * be audio. A file passes on either its MIME type or its extension, because browsers leave the
 * type empty for formats the operating system does not know (often FLAC and Opus).
 */
export function rejectFile(file: FileInfo): string | undefined {
  if (file.size === 0) return `${file.name} is empty.`;
  if (extension(file.name) === 'mxl' || file.type === MXL_TYPE) {
    return `${file.name} is compressed MusicXML, which can't be read yet. Export it as uncompressed MusicXML (.musicxml) instead.`;
  }
  const audioType = file.type.startsWith('audio/') || file.type === 'video/mp4';
  if (!audioType && !AUDIO_EXTENSIONS.has(extension(file.name)) && !scoreFormat(file))
    return `${file.name} doesn't look like an audio, MIDI or MusicXML file. Try a WAV, MP3, M4A, FLAC, OGG, MIDI or MusicXML file.`;
  return undefined;
}

/** The error's name, for DOMExceptions and Errors alike. */
function errorName(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';
}

/**
 * Turn a failure from `analyzeFile()` into a sentence a listener understands. Decoding fails with
 * an `EncodingError` (or, in older browsers, a plain error raised while decoding) when the file
 * is damaged or the browser lacks the codec; anything later is a fault in the analysis.
 */
export function describeError(error: unknown, file: FileInfo, stage: ProgressStage): string {
  const name = errorName(error);
  if (name === 'ScoreError') {
    const detail =
      typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : '';
    const format = FORMAT_NAMES[scoreFormat(file) ?? 'midi'];
    return `${file.name} couldn't be read as ${format} file. ${detail}`.trim();
  }
  if (name === 'QuotaExceededError' || name === 'RangeError')
    return `${file.name} is too long to analyse in this browser: it ran out of memory. Try a shorter excerpt.`;
  if (stage === 'decoding' || name === 'EncodingError')
    return `This browser couldn't read the audio in ${file.name}. The file may be damaged, or in a format this browser can't decode. Try converting it to WAV or MP3.`;
  const detail = error instanceof Error ? error.message : String(error);
  return `The analysis of ${file.name} stopped with an error: ${detail}`;
}

const STEP_LABELS: Record<'decoding' | 'reading' | 'rendering' | AnalysisStage, string> = {
  decoding: 'Decoding the audio',
  reading: 'Reading the score',
  rendering: 'Rendering the notes for playback',
  chroma: 'Measuring pitch content',
  onsets: 'Finding note onsets',
  beats: 'Tracking the beat',
  chords: 'Detecting chords',
  keys: 'Detecting the key',
  harmony: 'Reading the harmony',
  sections: 'Finding the sections',
};

/**
 * What the progress line says. `decoding` and `mono` are reported as they start; each analysis
 * stage is reported as it ends, so the line names the stage that runs next.
 */
export function stageLabel(stage: ProgressStage): string {
  if (stage === 'decoding' || stage === 'reading' || stage === 'rendering') {
    return STEP_LABELS[stage];
  }
  if (stage === 'mono') return STEP_LABELS.chroma;
  const next = ANALYSIS_STAGES[ANALYSIS_STAGES.indexOf(stage) + 1];
  return next ? STEP_LABELS[next] : 'Finishing';
}

/** The first file of a drop or a picker selection; extra files are ignored. */
export function firstFile<T>(files: ArrayLike<T> | null | undefined): T | undefined {
  return files && files.length > 0 ? files[0] : undefined;
}
