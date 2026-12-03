// Detects notes with Spotify's Basic Pitch model on TF.js's WebGL backend (ADR 0023). It stays
// alive between files so the model and its shaders load once. Each run happens inside a TF.js
// engine scope, because `evaluateModel` does not dispose its tensors; memory returns to its level
// after the model loaded. Without hardware-accelerated WebGL it answers `unavailable`: the CPU
// backend runs at about 22× real time.
import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch';
import * as tf from '@tensorflow/tfjs';
import type { NoteEvent } from '@/core/notes.ts';
import { isSoftwareRenderer, webglRenderer } from './gpu.ts';
import type { MelodyMessage, MelodyRequest } from './protocol.ts';

/** Basic Pitch's Python defaults (onset, frame, minimum note in frames); see ADR 0023. */
const ONSET_THRESHOLD = 0.5;
const FRAME_THRESHOLD = 0.3;
const MIN_NOTE_FRAMES = 11;

const NO_ACCELERATION =
  'Melody detection needs graphics acceleration (WebGL on a graphics processor), which this browser is not providing.';

interface WorkerScope {
  postMessage(message: MelodyMessage): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<MelodyRequest>) => void): void;
}
const scope = self as unknown as WorkerScope;
// oxlint-disable-next-line unicorn/require-post-message-target-origin
const post = (message: MelodyMessage) => scope.postMessage(message);

type Model =
  { readonly kind: 'ready'; readonly basicPitch: BasicPitch } | { readonly kind: 'none' };

/** Set up the WebGL backend and load the model from the app's own origin, once. */
let model: Promise<Model> | undefined;
function loadModel(): Promise<Model> {
  model ??= (async (): Promise<Model> => {
    const renderer = webglRenderer();
    if (renderer === undefined || isSoftwareRenderer(renderer)) return { kind: 'none' };
    if (!(await tf.setBackend('webgl'))) return { kind: 'none' };
    await tf.ready();
    const url = new URL(
      `${import.meta.env.BASE_URL}models/basic-pitch/model.json`,
      self.location.href,
    );
    const basicPitch = new BasicPitch(tf.loadGraphModel(url.href));
    await basicPitch.model;
    return { kind: 'ready', basicPitch };
  })();
  // A failed load (a network hiccup) is tried again with the next file.
  model.catch(() => (model = undefined));
  return model;
}

async function detect(request: MelodyRequest): Promise<void> {
  const { id } = request;
  const loaded = await loadModel();
  if (loaded.kind === 'none') {
    post({ type: 'unavailable', id, message: NO_ACCELERATION });
    return;
  }
  const started = performance.now();
  const frames: number[][] = [];
  const onsets: number[][] = [];
  tf.engine().startScope();
  try {
    await loaded.basicPitch.evaluateModel(
      request.samples,
      (f, o) => {
        frames.push(...f);
        onsets.push(...o);
      },
      (fraction) => post({ type: 'progress', id, fraction }),
    );
  } finally {
    tf.engine().endScope();
  }
  const events = noteFramesToTime(
    outputToNotesPoly(frames, onsets, ONSET_THRESHOLD, FRAME_THRESHOLD, MIN_NOTE_FRAMES),
  );
  const notes: NoteEvent[] = events
    .map((n) => ({
      start: n.startTimeSeconds,
      end: n.startTimeSeconds + n.durationSeconds,
      pitch: n.pitchMidi,
      velocity: n.amplitude,
    }))
    .toSorted((a, b) => a.start - b.start || a.pitch - b.pitch);
  post({
    type: 'notes',
    id,
    notes,
    seconds: (performance.now() - started) / 1000,
    tensorBytes: tf.memory().numBytes,
  });
}

// One run at a time: engine scopes must not interleave.
let queue = Promise.resolve();
scope.addEventListener('message', (event) => {
  const request = event.data;
  queue = queue.then(() =>
    detect(request).catch((error: unknown) =>
      post({
        type: 'error',
        id: request.id,
        message: error instanceof Error ? error.message : String(error),
      }),
    ),
  );
});
