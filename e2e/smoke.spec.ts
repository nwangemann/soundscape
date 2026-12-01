import { expect, test } from '@playwright/test';

test('the app loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'soundscape' })).toBeVisible();
});

// The bundled sample is a real recording (GuitarSet, CC BY 4.0): Bb major, 117 BPM,
// I–V–vi–iii–IV–I–IV–V twice. The detector reads it correctly, so this checks the whole path from
// the button to the explanations on real audio.
test('the bundled sample is analysed from the app itself', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL ?? '').origin;
  const requests: string[] = [];
  context.on('request', (request) => requests.push(request.url()));

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'CC BY 4.0' })).toBeVisible();
  await page.getByRole('button', { name: 'Try a sample' }).click();

  const header = page.getByRole('status', { name: 'Analysis results' });
  await expect(header).toBeVisible({ timeout: 30_000 });
  await expect(header.getByRole('heading')).toHaveText(/GuitarSet rock comping/);
  await expect(header.getByRole('definition')).toHaveText([
    'Bb major uncertain: G minor (the relative minor, with the same notes) fits almost as well',
    /^11[67] BPM$/,
    /^\d+(?:\.\d)? s$/,
  ]);

  // The opening chords, in order, with their numerals.
  const chords = page.locator('.chord .chord-name');
  await expect(chords.first()).toHaveText('Bb');
  await expect(page.locator('.chord .chord-numeral').first()).toHaveText('I');
  expect(await chords.count()).toBeGreaterThanOrEqual(12);

  // An explanation of a cadence that seeks the timeline when shown.
  const cadence = page.locator('button.explanation-title', { hasText: /cadence/i }).first();
  await expect(cadence).toBeVisible();
  await cadence.click();
  await expect(page.locator('.chord[data-linked]').first()).toBeVisible();

  // The sample came from the app's own origin; nothing else was fetched.
  expect(requests.some((url) => url.endsWith('/samples/guitarset-rock-bb.flac'))).toBe(true);
  expect(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('blob:'))).toEqual([]);
});
