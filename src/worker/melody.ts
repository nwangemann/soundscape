// Main-thread side of melody detection (ADR 0023): resample decoded audio to the model's mono
// 22.05 kHz, then hand it to one long-lived melody worker, started on first use so TF.js and the
// model load only when a melody is wanted.
import type { NoteEvent } from '@/core/notes.ts';
import { MELODY_SAMPLE_RATE, type MelodyMessage, type MelodyRequest } from './protocol.ts';

export type MelodyResult =
  | {
      readonly kind: 'notes';
      readonly notes: readonly NoteEvent[];
      /** Time spent detecting, in seconds. */
      readonly seconds: number;
    }
  /** No hardware-accelerated WebGL: `message` says so plainly. */
  | { readonly kind: 'unavailable'; readonly message: string };

/**
 * Mix decoded channels to mono and resample them to `MELODY_SAMPLE_RATE` with the browser's own
 * resampler. The channels are copied first, so they can be transferred elsewhere straight after
 * this call returns its promise. The OfflineAudioContext renders silently; nothing plays.
 */
export function resampleForMelody(
  channels: readonly Float32Array[],
  sampleRate: number,
): Promise<Float32Array> {
  const length = channels[0]?.length ?? 0;
  const frames = Math.max(1, Math.ceil((length * MELODY_SAMPLE_RATE) / sampleRate));
  const context = new OfflineAudioContext(1, frames, MELODY_SAMPLE_RATE);
  const buffer = context.createBuffer(channels.length || 1, Math.max(1, length), sampleRate);
  channels.forEach((channel, c) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
  const source = context.createBufferSource();
  source.buffer = buffer;
  // A one-channel destination downmixes with the speaker rules: stereo becomes (L + R) / 2.
  source.connect(context.destination);
  source.start();
  return context.startRendering().then((rendered) => rendered.getChannelData(0));
}

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<
  number,
  {
    resolve: (result: MelodyResult) => void;
    reject: (error: Error) => void;
    onProgress?: (fraction: number) => void;
  }
>();

function melodyWorker(): Worker {
  if (worker) return worker;
  const started = new Worker(new URL('./melody.worker.ts', import.meta.url), {
    type: 'module',
    name: 'melody',
  });
  started.addEventListener('message', (event: MessageEvent<MelodyMessage>) => {
    const message = event.data;
    const request = pending.get(message.id);
    if (!request) return;
    if (message.type === 'progress') {
      request.onProgress?.(message.fraction);
      return;
    }
    pending.delete(message.id);
    if (message.type === 'notes')
      request.resolve({ kind: 'notes', notes: message.notes, seconds: message.seconds });
    else if (message.type === 'unavailable')
      request.resolve({ kind: 'unavailable', message: message.message });
    else request.reject(new Error(message.message));
  });
  started.addEventListener('error', (event) => {
    // The worker could not start or crashed: fail what is waiting and start afresh next time.
    started.terminate();
    worker = undefined;
    const error = new Error(event.message || 'The melody worker failed to start');
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  });
  worker = started;
  return started;
}

/**
 * Detect the notes in mono audio at `MELODY_SAMPLE_RATE` (from `resampleForMelody`). The samples
 * are transferred to the worker, so the array is unusable afterwards.
 */
export function detectMelody(
  samples: Float32Array,
  onProgress?: (fraction: number) => void,
): Promise<MelodyResult> {
  const id = nextId++;
  return new Promise<MelodyResult>((resolve, reject) => {
    pending.set(id, { resolve, reject, ...(onProgress && { onProgress }) });
    const request: MelodyRequest = { type: 'melody', id, samples };
    melodyWorker().postMessage(request, [samples.buffer as ArrayBuffer]);
  });
}
