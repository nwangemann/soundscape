import { expect, test } from '@playwright/test';

// The page background is a choice cycled by one button; it is kept on this device. The waveform
// draws only once a file is analysed, so the sample is loaded first.
test('the background button cycles, wraps and is remembered', async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: /^Background: / });
  const canvases = page.locator('.backdrop canvas');
  await expect(button).toHaveText('Background: Waveform');

  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(canvases).toHaveCount(4, { timeout: 30_000 });

  await button.click();
  await expect(button).toHaveText('Background: Off');
  await expect(canvases).toHaveCount(0);

  await button.click();
  await expect(button).toHaveText('Background: Waveform');
  await expect(canvases).toHaveCount(4);

  await button.click();
  await page.reload();
  await expect(button).toHaveText('Background: Off');
});

test('a stored value the app does not know reads as Waveform', async ({ page }) => {
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'disco')");
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Background: / })).toHaveText(
    'Background: Waveform',
  );
});

test('the background button is left out of print', async ({ page }) => {
  await page.goto('/');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: /^Background: / })).toBeHidden();
});

test('the background button does not cover the footer on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  const footer = page.locator('.site-footer');
  await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
  await expect(footer).toBeInViewport();
  const button = await page.getByRole('button', { name: /^Background: / }).boundingBox();
  const box = await footer.boundingBox();
  expect(button).not.toBeNull();
  expect(box).not.toBeNull();
  const overlaps =
    button!.x < box!.x + box!.width &&
    box!.x < button!.x + button!.width &&
    button!.y < box!.y + box!.height &&
    box!.y < button!.y + button!.height;
  expect(overlaps).toBe(false);
});
