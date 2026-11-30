// Main-thread side of the analysis: decode a file with Web Audio, hand the channels to the
// worker and resolve with its result. Nothing leaves the device.
import type { Analysis, AnalysisStage } from '@/core/analysis.ts';
import type { AnalyzeRequest, WorkerMessage } from './protocol.ts';

export interface DecodedAudio {
  readonly channels: Float32Array[];
  readonly sampleRate: number;
  readonly duration: number;
}

export interface AnalysisResult {
  readonly analysis: Analysis;
  /** Time spent in the worker (mono mix and analysis), in seconds. */
  readonly seconds: number;
}

export type ProgressStage = 'decoding' | 'mono' | AnalysisStage;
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

/** Run the analysis in a new worker, which ends when the analysis does. */
export function analyzeInWorker(
  audio: DecodedAudio,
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
        if (message.type === 'result')
          resolve({ analysis: message.analysis, seconds: message.seconds });
        else reject(new Error(message.message));
      }
    });
    worker.addEventListener('error', (event) => {
      worker.terminate();
      reject(new Error(event.message || 'The analysis worker failed to start'));
    });
    const request: AnalyzeRequest = {
      type: 'analyze',
      channels: audio.channels,
      sampleRate: audio.sampleRate,
    };
    worker.postMessage(
      request,
      audio.channels.map((channel) => channel.buffer as ArrayBuffer),
    );
  });
}

/** Decode a file and analyse it off the main thread, reporting progress from 0 to 1. */
export async function analyzeFile(
  file: Blob,
  onProgress?: ProgressListener,
): Promise<AnalysisResult & { readonly duration: number }> {
  onProgress?.('decoding', 0);
  const audio = await decodeAudio(await file.arrayBuffer());
  const result = await analyzeInWorker(audio, onProgress);
  return { ...result, duration: audio.duration };
}
