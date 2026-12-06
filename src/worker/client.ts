// Main-thread side of the analysis: decode a file with Web Audio (or pass a score file's bytes),
// hand it to the worker and resolve with its result. Nothing leaves the device.
import type { Analysis } from '@/core/analysis.ts';
import { scoreFormat } from '@/ui/files.ts';
import { resampleForMelody } from './melody.ts';
import type { AnalyzeRequest, WorkerMessage, WorkerRequest, WorkerStage } from './protocol.ts';

export interface DecodedAudio {
  readonly channels: Float32Array[];
  readonly sampleRate: number;
  readonly duration: number;
}

export interface AnalysisResult {
  readonly analysis: Analysis;
  /** Time spent in the worker (mono mix or score reading, and analysis), in seconds. */
  readonly seconds: number;
  /** Loudness outline of the whole audio (0 to 1 per span), drawn as the page background. */
  readonly envelope: Float32Array;
  /** For a MIDI or MusicXML file, its notes rendered as a WAV for playback. */
  readonly audio?: Blob;
  /**
   * For an audio file, its mono mix at the melody model's 22.05 kHz, ready for `detectMelody`
   * once the chords are shown. Undefined for score files, or if resampling failed.
   */
  readonly melodyAudio?: Float32Array;
}

export type ProgressStage = 'decoding' | WorkerStage;
export type ProgressListener = (stage: ProgressStage, fraction: number) => void;

/**
 * Decode an encoded audio file (WAV, MP3, AAC, FLAC… whatever the browser supports) at its own
 * sample rate. `decodeAudioData` needs an audio context, which workers do not have, so this runs
 * on the main thread; the OfflineAudioContext is never started and plays nothing.
 */
export async function decodeAudio(bytes: ArrayBuffer): Promise<DecodedAudio> {
  const context = new OfflineAudioContext(1, 1, 44100);
  const buffer = await context.decodeAudioData(bytes);
  // Copies, so the arrays can be transferred to the worker without touching the AudioBuffer.
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => {
    const channel = new Float32Array(buffer.length);
    buffer.copyFromChannel(channel, c);
    return channel;
  });
  return { channels, sampleRate: buffer.sampleRate, duration: buffer.duration };
}

/** Run one request in a new worker, which ends when the analysis does. */
function runWorker(
  request: WorkerRequest,
  transfer: Transferable[],
  onProgress?: ProgressListener,
): Promise<AnalysisResult> {
  const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), {
    type: 'module',
    name: 'analysis',
  });
  return new Promise<AnalysisResult>((resolve, reject) => {
    worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === 'progress') onProgress?.(message.stage, message.fraction);
      else {
        worker.terminate();
        if (message.type === 'result') {
          resolve({
            analysis: message.analysis,
            seconds: message.seconds,
            envelope: message.envelope,
            ...(message.audio && { audio: new Blob([message.audio], { type: 'audio/wav' }) }),
          });
        } else {
          const error = new Error(message.message);
          if (message.input) error.name = 'ScoreError';
          reject(error);
        }
      }
    });
    worker.addEventListener('error', (event) => {
      worker.terminate();
      reject(new Error(event.message || 'The analysis worker failed to start'));
    });
    worker.postMessage(request, transfer);
  });
}

/** Run the analysis of decoded audio in a new worker. */
export function analyzeInWorker(
  audio: DecodedAudio,
  onProgress?: ProgressListener,
): Promise<AnalysisResult> {
  const request: AnalyzeRequest = {
    type: 'analyze',
    channels: audio.channels,
    sampleRate: audio.sampleRate,
  };
  return runWorker(
    request,
    audio.channels.map((channel) => channel.buffer as ArrayBuffer),
    onProgress,
  );
}

/**
 * Analyse a file off the main thread, reporting progress from 0 to 1. Audio is decoded here
 * first; a MIDI or MusicXML file goes to the worker as bytes, and its result carries the notes
 * rendered as a WAV (`audio`) for playback. Audio also comes back resampled for the melody
 * (`melodyAudio`).
 */
export async function analyzeFile(
  file: Blob & { readonly name?: string },
  onProgress?: ProgressListener,
): Promise<AnalysisResult> {
  const format = scoreFormat({ name: file.name ?? '', type: file.type });
  if (format) {
    onProgress?.('reading', 0);
    const bytes = await file.arrayBuffer();
    return runWorker({ type: 'analyze-score', format, bytes }, [bytes], onProgress);
  }
  onProgress?.('decoding', 0);
  const audio = await decodeAudio(await file.arrayBuffer());
  // Copies the channels before they are transferred, and renders alongside the analysis.
  const melodyAudio = resampleForMelody(audio.channels, audio.sampleRate).catch(() => undefined);
  const result = await analyzeInWorker(audio, onProgress);
  const resampled = await melodyAudio;
  return resampled ? { ...result, melodyAudio: resampled } : result;
}
