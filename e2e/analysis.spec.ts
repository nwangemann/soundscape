import { expect, test } from '@playwright/test';
import { arrange } from '../src/testset/arrange.ts';
import { PIECES } from '../src/testset/pieces.ts';
import { expandPiece } from '../src/testset/score.ts';
import { DEFAULT_SAMPLE_RATE, render } from '../src/testset/synth.ts';
import { encodeWav } from '../src/testset/wav.ts';

// The clip is a synthetic test-set piece rendered by the project's own synth, so its key and
// tempo are known exactly and no audio file needs to be committed.
function renderClip(id: string) {
  const piece = PIECES.find((p) => p.id === id);
  if (!piece) throw new Error(`No test piece ${id}`);
  const truth = expandPiece(piece);
  const samples = render(arrange(piece, truth), truth.duration, DEFAULT_SAMPLE_RATE);
  return { piece, wav: Buffer.from(encodeWav(samples, DEFAULT_SAMPLE_RATE)) };
}

test('the worker returns an analysis for a clip', async ({ page }) => {
  const { piece, wav } = renderClip('pop-01-g-axis');
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url()));

  await page.goto('/');
  await page
    .getByLabel('Audio file')
    .setInputFiles({ name: `${piece.id}.wav`, mimeType: 'audio/wav', buffer: wav });

  const output = page.getByRole('status', { name: 'Analysis' });
  await expect(output).toBeVisible({ timeout: 30_000 });
  await expect(output).toContainText('Key G major');
  await expect(output).toContainText(`tempo ${piece.bpm} BPM`);
  expect(workers.some((url) => url.includes('analysis'))).toBe(true);
});
