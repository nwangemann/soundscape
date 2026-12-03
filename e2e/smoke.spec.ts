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
    /^11[67] BPM · [34] beats per bar/,
    /^\d+(?:\.\d)? s$/,
  ]);

  // The opening chords, in order, with their numerals.
  const chords = page.locator('.chord .chord-name');
  await expect(chords.first()).toHaveText('Bb');
  await expect(page.locator('.chord .chord-numeral').first()).toHaveText('I');
  expect(await chords.count()).toBeGreaterThanOrEqual(12);

  // The form: the progression is played twice, so two A sections; clicking the second seeks to it.
  const sections = page.getByRole('list', { name: 'Sections' }).getByRole('button');
  await expect(sections).toHaveCount(2);
  await expect(sections.first()).toHaveAccessibleName(/^Section A, first time, 0:00 to /);
  const repeat = sections.nth(1);
  await expect(repeat).toHaveAccessibleName(/^Section A, second time, /);
  await repeat.click();
  await expect(repeat).toHaveAttribute('aria-current', 'true');
  await expect(page.getByText(/^0:1[5-7] \/ 0:3\d/)).toBeVisible();

  // Bar lines from the detected downbeats run across the chord lane, one per bar.
  const barLines = page.locator('.timeline-bars .bar-line');
  expect(await barLines.count()).toBeGreaterThanOrEqual(8);
  await expect(barLines.first()).toHaveAttribute('data-bar', '1');

  // An explanation of a cadence that seeks the timeline when shown.
  const cadence = page.locator('button.explanation-title', { hasText: /cadence/i }).first();
  await expect(cadence).toBeVisible();
  await cadence.click();
  await expect(page.locator('.chord[data-linked]').first()).toBeVisible();

  // The sample came from the app's own origin; nothing else was fetched.
  expect(requests.some((url) => url.endsWith('/samples/guitarset-rock-bb.flac'))).toBe(true);
  expect(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('blob:'))).toEqual([]);
});

/** The `left: …%` a timeline element is placed at, from its inline style. */
const leftOf = (style: string | null) => /left:\s*([\d.]+)%/.exec(style ?? '')?.[1];

// The listener fixes the bars: a meter from the header, a bar start from the chord editor, and
// undo puts each back.
test('the bars can be corrected on the sample', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const header = page.getByRole('status', { name: 'Analysis results' });
  const tempo = header.getByRole('definition').nth(1);
  await expect(tempo).toHaveText(/^11[67] BPM · [34] beats per bar/, { timeout: 30_000 });
  const detectedMeter = (await tempo.getByRole('button').textContent()) ?? '';

  const barLines = page.locator('.timeline-bars .bar-line');
  const detected = await barLines.count();
  expect(detected).toBeGreaterThanOrEqual(8);

  // Three beats per bar: more, shorter bars.
  await tempo.getByRole('button', { name: /beats per bar/ }).click();
  const editor = page.getByRole('form', { name: 'Edit meter' });
  await editor.getByLabel('Beats per bar').selectOption('3');
  await editor.getByRole('button', { name: 'Apply' }).click();
  await expect(tempo).toContainText('3 beats per bar');
  await expect(tempo).toContainText('bars set by you');
  await expect(barLines).not.toHaveCount(detected);
  const threes = await barLines.count();
  expect(threes).toBeGreaterThan(detected);

  // Half-time halves the tempo; undo restores it.
  await editor.getByRole('button', { name: 'Half-time' }).click();
  await expect(tempo).toHaveText(/^(58|59) BPM · 3 beats per bar/);
  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const undo = timeline.getByRole('button', { name: 'Undo last change' });
  await undo.click();
  await expect(barLines).toHaveCount(threes);
  await undo.click();
  await expect(barLines).toHaveCount(detected);
  await expect(tempo.getByRole('button')).toHaveText(detectedMeter);
  await expect(tempo).not.toContainText('set by you');

  // "A bar starts here" on the third chord puts a bar line where that chord starts.
  const blocks = timeline.getByRole('list', { name: 'Chords' }).getByRole('listitem');
  const third = blocks.nth(2);
  await third.getByRole('button').click();
  const chordEditor = timeline.getByRole('form', { name: /^Edit chord at / });
  await chordEditor.getByRole('button', { name: 'A bar starts here' }).click();
  await expect(tempo).toContainText('bars set by you');
  const at = leftOf(await third.getAttribute('style'));
  expect(at).toBeDefined();
  const lefts = (
    await barLines.evaluateAll((lines) => lines.map((l) => l.getAttribute('style')))
  ).map(leftOf);
  expect(lefts).toContain(at);
  await undo.click();
  await expect(barLines).toHaveCount(detected);
});

// The practice bar's Play button is the real-gesture path the practice tools build on.
test('Play on the practice bar plays the sample and moves the clock', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByRole('status', { name: 'Analysis results' })).toBeVisible({
    timeout: 30_000,
  });

  const practice = page.getByRole('group', { name: 'Practice' });
  const clock = practice.locator('.practice-clock');
  await expect(clock).toHaveText(/^0:00 \/ 0:3\d$/);
  await practice.getByRole('button', { name: 'Play' }).click();
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(clock).toHaveText(/^0:0[2-9] \/ 0:3\d$/, { timeout: 5_000 });

  // Pause from the button, then Space on the track (not a button) plays again.
  await practice.getByRole('button', { name: 'Pause' }).click();
  await expect(practice.getByRole('button', { name: 'Play' })).toBeVisible();
  const audio = page.locator('.timeline audio');
  expect(await audio.evaluate((element: { paused: boolean }) => element.paused)).toBe(true);
  await page.getByRole('region', { name: 'Chord timeline' }).focus();
  await page.keyboard.press('Space');
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  // Space on a chord button selects the chord and leaves playback alone.
  await page.locator('.chord').first().focus();
  await page.keyboard.press('Space');
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.locator('.chord').first()).toHaveAttribute('aria-pressed', 'true');
});
