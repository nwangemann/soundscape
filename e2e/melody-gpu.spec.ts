import { expect, test } from '@playwright/test';
import { sampleLane } from './melody-lane.ts';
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

test('the sample gets a melody lane under its chords, and a click on it seeks', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const lane = await sampleLane(page);
  const status = lane.locator('.melody-status');
  await expect(status).not.toHaveAttribute('data-kind', 'working', { timeout: 30_000 });
  test.skip(
    (await status.getAttribute('data-kind')) === 'unavailable',
    'This browser has no hardware WebGL for the model',
  );
  await expect(lane).toContainText('beta');
  // The sample's top line is the guitar's highest strings, A2 to A4 or so.
  await expect(lane.locator('.visually-hidden')).toHaveText(
    /^Melody line: \d+ notes from [A-G][#b]?[23] to [A-G][#b]?[45]$/,
  );
  expect(await lane.locator('.melody-note').count()).toBeGreaterThan(20);
  await expect(page.locator('.timeline-hint p')).toContainText('click the melody to jump there');

  const notes = lane.locator('.melody-notes');
  await notes.scrollIntoViewIfNeeded();
  const box = await notes.boundingBox();
  if (!box) throw new Error('The melody lane has no box');
  // Six seconds into the 32 s timeline; the note there is named in the caption.
  await page.mouse.click(box.x + (box.width * 6) / 32, box.y + box.height / 2);
  await expect(page.locator('.timeline-hint p')).toContainText(/^0:0[56] \/ 0:3[23]/);
  await expect(lane.locator('[data-current]')).toHaveCount(1);
  await expect(status).toHaveText(/^[A-G][#b]?\d$/);
});
