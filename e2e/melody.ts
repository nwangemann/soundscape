import type { Page } from '@playwright/test';
import { readdirSync } from 'node:fs';

// Helpers for the melody worker tests: the built worker (ADR 0023) is driven directly with tones
// made in the page. Headless Chromium renders WebGL with SwiftShader unless told to use the real
// GPU, and the model is then far too slow, so the worker refuses it; these flags give it the GPU
// on macOS. Without a GPU (CI on Linux) the GPU test skips itself.
export const GPU_FLAGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];

/** The built melody worker's path, from the `dist/` that `vite preview` serves. */
function melodyWorkerPath(): string {
  const file = readdirSync('dist/assets').find((name) => /^melody\.worker-[\w-]+\.js$/.test(name));
  if (!file) throw new Error('No melody worker in dist/assets: build first');
  return `/assets/${file}`;
}

// The callback passed to evaluate runs in the browser; Node's types lack its Worker.
declare const Worker: new (
  url: string,
  options: { type: 'module' },
) => {
  addEventListener(type: 'message', listener: (event: { data: Run }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: Run }) => void): void;
  postMessage(message: unknown, transfer: ArrayBuffer[]): void;
  terminate(): void;
};

export interface Run {
  readonly type: string;
  readonly notes?: { start: number; end: number; pitch: number }[];
  readonly tensorBytes?: number;
  readonly message?: string;
}

/**
 * Start the worker and run each melody (MIDI pitches, half a second each) through it in turn: a
 * tone with a few harmonics per note at 22.05 kHz, as `resampleForMelody` would hand it over.
 */
export function runMelodies(page: Page, melodies: number[][]): Promise<Run[]> {
  return page.evaluate(
    async ({ path, tunes }) => {
      const rate = 22050;
      const worker = new Worker(path, { type: 'module' });
      const run = (id: number, pitches: number[]) =>
        new Promise<Run>((resolve) => {
          const step = rate / 2;
          const samples = new Float32Array(step * (pitches.length + 1));
          pitches.forEach((pitch, n) => {
            const f = 440 * 2 ** ((pitch - 69) / 12);
            for (let i = 0; i < step; i++) {
              const t = i / rate;
              const envelope = Math.min(1, i / 200) * Math.exp(-2 * t);
              let value = 0;
              for (let h = 1; h <= 4; h++) value += Math.sin(2 * Math.PI * f * h * t) / h;
              samples[n * step + i] = 0.3 * envelope * value;
            }
          });
          worker.addEventListener('message', function listen(event: { data: Run }) {
            if (event.data.type === 'progress') return;
            worker.removeEventListener('message', listen);
            resolve(event.data);
          });
          worker.postMessage({ type: 'melody', id, samples }, [samples.buffer]);
        });
      const runs: Run[] = [];
      for (const [id, pitches] of tunes.entries()) runs.push(await run(id, pitches));
      worker.terminate();
      return runs;
    },
    { path: melodyWorkerPath(), tunes: melodies },
  );
}
