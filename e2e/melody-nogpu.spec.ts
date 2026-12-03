import { expect, test } from '@playwright/test';
import { runMelodies } from './melody.ts';

// Without a GPU, Chromium has no WebGL or only its software renderer.
test.use({ launchOptions: { args: ['--disable-gpu'] } });

test('the melody worker says plainly that it needs graphics acceleration', async ({ page }) => {
  await page.goto('/');
  const [run] = await runMelodies(page, [[60]]);
  expect(run?.type).toBe('unavailable');
  expect(run?.message).toMatch(/needs graphics acceleration/);
});
