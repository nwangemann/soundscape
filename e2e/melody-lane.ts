import type { Page } from '@playwright/test';

/** Press "Try a sample" and return the melody lane once the chords are shown. */
export async function sampleLane(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const lane = page.getByRole('group', { name: 'Melody (beta)' });
  await lane.waitFor({ timeout: 30_000 });
  return lane;
}
