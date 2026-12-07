import { expect, test, type Locator, type Page } from '@playwright/test';

/** Loads the sample and opens the meter editor's "Beats per bar" control. */
async function openMeter(page: Page): Promise<Locator> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const header = page.getByRole('status', { name: 'Analysis results' });
  const meter = header.getByRole('button', { name: /beats per bar/ });
  await expect(meter).toBeVisible({ timeout: 30_000 });
  await meter.click();
  return page.getByRole('radiogroup', { name: 'Beats per bar' });
}

/** The horizontal centre of an element on screen. */
async function centreX(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not rendered');
  return box.x + box.width / 2;
}

// The meter is a row of radios; a comet thumb travels along an arc to the checked one.
test('beats per bar is a segmented control the thumb follows', async ({ page }) => {
  const group = await openMeter(page);
  await expect(group.getByRole('radio')).toHaveCount(4);
  await expect(group.getByRole('radio', { checked: true })).toHaveAccessibleName(/^[34]$/);

  const thumb = group.locator('.segmented-thumb');
  await group.getByLabel('6').check();
  await expect(thumb).toHaveCSS('offset-distance', '100%');
  await expect(group.locator('.segmented-tail')).toHaveCSS('offset-distance', '100%');

  // Arrow keys are the radios' own; the thumb comes to rest over the checked option.
  await page.keyboard.press('ArrowLeft');
  await expect(group.getByLabel('4')).toBeChecked();
  await expect(thumb).not.toHaveCSS('offset-distance', '100%');
  const option = group.locator('.segmented-option').nth(2);
  await expect
    .poll(async () => Math.abs((await centreX(thumb)) - (await centreX(option))))
    .toBeLessThan(1);

  await group.getByLabel('2').check();
  await expect(thumb).toHaveCSS('offset-distance', '0%');
});

test('under reduced motion the thumb takes a straight line and has no tail', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const group = await openMeter(page);
  await group.getByLabel('4').check();
  const thumb = group.locator('.segmented-thumb');
  await expect(thumb).toHaveCSS('offset-distance', /^66\.66\d*%$/);
  await expect(thumb).toHaveCSS('transition-duration', '0.2s');
  await expect(group.locator('.segmented-tail')).toBeHidden();
});
