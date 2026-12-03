import { expect, test } from '@playwright/test';
import { GPU_FLAGS, runMelodies, type Run } from './melody.ts';

test.use({ launchOptions: { args: GPU_FLAGS } });

const pitches = (run?: Run) => new Set(run?.notes?.map((note) => note.pitch));

test('two runs find their notes and leave no tensors behind', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const runs = await runMelodies(page, [
    [60, 64, 67, 72],
    [69, 65, 62, 57, 62, 65],
  ]);
  test.skip(runs[0]?.type === 'unavailable', 'This browser has no hardware WebGL for the model');
  const [first, second] = runs;
  expect(first?.type, first?.message).toBe('notes');
  expect(second?.type, second?.message).toBe('notes');
  for (const pitch of [60, 64, 67, 72]) expect(pitches(first)).toContain(pitch);
  for (const pitch of [69, 65, 62, 57]) expect(pitches(second)).toContain(pitch);
  // A leak grows by about 1 MB per second of audio; the second run is longer than the first.
  expect(second?.tensorBytes).toBe(first?.tensorBytes);
});
