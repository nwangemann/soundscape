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
  await expect(button).toHaveText('Background: Dots');
  await expect(canvases).toHaveCount(0);
  await expect(page.locator('.backdrop-dots')).toBeVisible();

  await button.click();
  await expect(button).toHaveText('Background: Spotlight');
  await expect(page.locator('.backdrop-spot')).toBeVisible();

  await button.click();
  await expect(button).toHaveText('Background: Ring');
  await expect(page.locator('.backdrop-ring-panel')).toHaveCount(8);

  await button.click();
  await expect(button).toHaveText('Background: Ripple');
  await expect(page.locator('.backdrop-water')).toBeVisible();

  await button.click();
  await expect(button).toHaveText('Background: Off');
  await expect(page.locator('.backdrop')).toHaveCount(0);

  await button.click();
  await expect(button).toHaveText('Background: Waveform');
  await expect(canvases).toHaveCount(4);

  for (let i = 0; i < 5; i++) await button.click();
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

test('Dots shows from page load, as decoration only', async ({ page }) => {
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'dots')");
  await page.goto('/');
  const dots = page.locator('.backdrop-dots');
  await expect(dots).toBeVisible();
  await expect(dots).toHaveAttribute('aria-hidden', 'true');
  await expect(dots).toHaveCSS('pointer-events', 'none');
  await expect(dots.locator('.backdrop-dots-field')).not.toHaveCSS('animation-name', 'none');
});

test('Dots holds still under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'dots')");
  await page.goto('/');
  await expect(page.locator('.backdrop-dots-field')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.backdrop-dots-sweep')).toBeHidden();
});

test('Spotlight follows the mouse and orbits while it rests', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'spotlight')");
  await page.goto('/');
  const spot = page.locator('.backdrop-spot');
  await expect(spot).toHaveAttribute('aria-hidden', 'true');
  await expect(spot).toHaveCSS('pointer-events', 'none');
  await expect(spot).toHaveClass(/backdrop-spot-idle/);

  await page.mouse.move(250, 600);
  await expect(spot).toHaveAttribute('style', /--spot-x: 25%;.*--spot-y: 75%;/);
  await expect(spot).not.toHaveClass(/backdrop-spot-idle/);
});

test('Spotlight does not orbit under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'spotlight')");
  await page.goto('/');
  const spot = page.locator('.backdrop-spot');
  await expect(spot).toBeVisible();
  await expect(spot).not.toHaveClass(/backdrop-spot-idle/);
  await expect(spot).toHaveCSS('transition-duration', '0s');
});

test('Ring shows from page load, as decoration only, and holds still under reduced motion', async ({
  page,
}) => {
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'ring')");
  await page.goto('/');
  const ring = page.locator('.backdrop-ring');
  await expect(ring).toBeVisible();
  await expect(ring).toHaveAttribute('aria-hidden', 'true');
  await expect(ring).toHaveCSS('pointer-events', 'none');
  await expect(ring.locator('.backdrop-ring-panel')).toHaveCount(8);
  const spin = ring.locator('.backdrop-ring-spin');
  await expect(spin).toHaveCSS('animation-name', 'backdrop-ring-turn');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(spin).toHaveCSS('animation-name', 'none');
});

test('Ripple: a press sends out one burst that clears itself; a drag leaves a wake', async ({
  page,
}) => {
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'ripple')");
  await page.goto('/');
  const water = page.locator('.backdrop-water');
  await expect(water).toHaveAttribute('aria-hidden', 'true');
  await expect(water).toHaveCSS('pointer-events', 'none');
  const ripples = page.locator('.backdrop-ripple');

  await page.mouse.click(60, 60);
  await expect(ripples).toHaveCount(1);
  await expect(ripples).toHaveCount(0, { timeout: 2_000 });

  // A drag on bare background leaves a burst every ~72 px.
  await page.mouse.move(40, 600);
  await page.mouse.down();
  await page.mouse.move(340, 600, { steps: 10 });
  await page.mouse.up();
  expect(await ripples.count()).toBeGreaterThanOrEqual(4);
  await expect(ripples).toHaveCount(0, { timeout: 2_500 });
});

test('Ripple: a drag that starts on a slider makes one burst, not a trail', async ({ page }) => {
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'ripple')");
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  // The app's own range input (the audio element's built-in seek bar keeps its presses).
  const slider = page.locator('input[type=range]').first();
  await expect(slider).toBeVisible({ timeout: 30_000 });
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + 300, box!.y + box!.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator('.backdrop-ripple')).toHaveCount(1);
});

test('Ripple is still and spawns nothing under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript("localStorage.setItem('soundscape.backdrop', 'ripple')");
  await page.goto('/');
  await expect(page.locator('.backdrop-water-caustics')).toHaveCSS('animation-name', 'none');
  await page.mouse.click(60, 60);
  await expect(page.locator('.backdrop-ripple')).toHaveCount(0);
});
