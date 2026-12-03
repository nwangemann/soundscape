import { expect, test } from '@playwright/test';
import { sampleLane } from './melody-lane.ts';
import { runMelodies } from './melody.ts';

// Without a GPU, Chromium has no WebGL or only its software renderer.
test.use({ launchOptions: { args: ['--disable-gpu'] } });

test('the melody worker says plainly that it needs graphics acceleration', async ({ page }) => {
  await page.goto('/');
  const [run] = await runMelodies(page, [[60]]);
  expect(run?.type).toBe('unavailable');
  expect(run?.message).toMatch(/needs graphics acceleration/);
});

test('without graphics acceleration the lane says so in place of notes', async ({ page }) => {
  const lane = await sampleLane(page);
  await expect(lane).toContainText('Melody detection needs graphics acceleration', {
    timeout: 30_000,
  });
  await expect(lane.locator('.melody-note')).toHaveCount(0);
  // The chords are unaffected.
  await expect(page.locator('.chord .chord-name').first()).toHaveText('Bb');
});
