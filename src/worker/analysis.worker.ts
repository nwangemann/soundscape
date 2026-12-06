// Runs the analysis off the main thread. Audio: mixes the decoded channels to mono, then calls
// `analyze()`. MIDI and MusicXML: reads the file, calls `analyzeScore()`, then renders the notes
// with the project's own synth to a WAV for playback. Both also return the audio's loudness outline
// for the page background. Progress is posted after each stage, then the result.
import { analyze, analyzeScore, type AnalyzeOptions } from '@/core/analysis.ts';
import { readMidi } from '@/core/midi.ts';
import { readMusicXml } from '@/core/musicxml.ts';
import type { Score } from '@/core/notes.ts';
import { loudnessEnvelope } from '@/core/envelope.ts';
import { mixToMono } from '@/core/mono.ts';
import { DEFAULT_SAMPLE_RATE, render } from '@/testset/synth.ts';
import { encodeWav } from '@/testset/wav.ts';
import type { WorkerMessage, WorkerRequest } from './protocol.ts';

// The project compiles against the DOM lib, so give the worker scope just the two members used.
interface WorkerScope {
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerRequest>) => void): void;
}
const scope = self as unknown as WorkerScope;
// A worker's postMessage has no target origin; the rule is for window.postMessage.
// oxlint-disable-next-line unicorn/require-post-message-target-origin
const post = (message: WorkerMessage, transfer: Transferable[] = []) =>
  scope.postMessage(message, transfer);

const progress: AnalyzeOptions = {
  onProgress: ({ stage, fraction }) => post({ type: 'progress', stage, fraction }),
};

/**
 * The score's pitched notes as the synth plays them (drums are not in the score), as a WAV, with
 * the loudness outline of that audio.
 */
function playback(score: Score): { audio: ArrayBuffer; envelope: Float32Array } {
  const notes = score.notes.map((n) => ({
    start: n.start,
    duration: n.end - n.start,
    midi: n.pitch,
    velocity: n.velocity,
  }));
  const samples = render({ notes, drums: [] }, score.duration + 1, DEFAULT_SAMPLE_RATE);
  return {
    audio: encodeWav(samples, DEFAULT_SAMPLE_RATE).buffer as ArrayBuffer,
    envelope: loudnessEnvelope(samples),
  };
}

scope.addEventListener('message', (event) => {
  const request = event.data;
  const started = performance.now();
  const seconds = () => (performance.now() - started) / 1000;
  if (request.type === 'analyze-score') {
    let score: Score;
    try {
      post({ type: 'progress', stage: 'reading', fraction: 0 });
      const bytes = new Uint8Array(request.bytes);
      score = request.format === 'midi' ? readMidi(bytes) : readMusicXml(bytes);
    } catch (error) {
      post({ type: 'error', message: messageOf(error), input: true });
      return;
    }
    try {
      const analysis = analyzeScore(score, progress);
      const elapsed = seconds();
      post({ type: 'progress', stage: 'rendering', fraction: 1 });
      const { audio, envelope } = playback(score);
      post({ type: 'result', analysis, seconds: elapsed, envelope, audio }, [
        audio,
        envelope.buffer as ArrayBuffer,
      ]);
    } catch (error) {
      post({ type: 'error', message: messageOf(error) });
    }
    return;
  }
  try {
    const samples = mixToMono(request.channels);
    post({ type: 'progress', stage: 'mono', fraction: 0 });
    const analysis = analyze({ samples, sampleRate: request.sampleRate }, progress);
    const elapsed = seconds();
    const envelope = loudnessEnvelope(samples);
    post({ type: 'result', analysis, seconds: elapsed, envelope }, [
      envelope.buffer as ArrayBuffer,
    ]);
  } catch (error) {
    post({ type: 'error', message: messageOf(error) });
  }
});

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
