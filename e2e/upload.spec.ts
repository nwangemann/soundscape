import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { readMidi } from '../src/core/midi.ts';
import { writeZip } from '../src/testset/zip.ts';
import { renderClip, renderMidiClip, renderMusicXmlClip } from './clip.ts';

const clip = renderClip('pop-01-g-axis');
const modulation = renderClip('mod-01-c-to-g-pivot');

// The callback passed to evaluateHandle runs in the browser; Node's types lack this DOM class.
declare const DataTransfer: new () => { readonly items: { add(file: File): unknown } };

/** Drop a file on the page the way a browser does when someone drags one in. */
async function dropFile(page: Page, name: string, type: string, bytes: Buffer) {
  const dataTransfer = await page.evaluateHandle(
    ({ fileName, fileType, base64 }) => {
      const binary = atob(base64);
      const data = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([data], fileName, { type: fileType }));
      return transfer;
    },
    { fileName: name, fileType: type, base64: bytes.toString('base64') },
  );
  const target = page.locator('main');
  await target.dispatchEvent('dragenter', { dataTransfer });
  await target.dispatchEvent('dragover', { dataTransfer });
  await target.dispatchEvent('drop', { dataTransfer });
}

test('a picked clip is analysed and nothing but the app itself is fetched', async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? '').origin;
  const requests: { method: string; url: string; body: boolean }[] = [];
  // The context sees requests from the page and from its workers.
  context.on('request', (request) =>
    requests.push({ method: request.method(), url: request.url(), body: !!request.postData() }),
  );
  const sockets: string[] = [];
  page.on('websocket', (socket) => sockets.push(socket.url()));
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url()));

  await page.goto('/');
  const loaded = requests.length;
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });

  const header = page.getByRole('status', { name: 'Analysis results' });
  await expect(header).toBeVisible({ timeout: 30_000 });
  await expect(header.getByRole('heading')).toHaveText(`${clip.piece.id}.wav`);
  await expect(header.getByRole('term')).toHaveText(['Key', 'Tempo', 'Analysis time']);
  await expect(header.getByRole('definition')).toHaveText([
    /^G major/,
    `${clip.piece.bpm} BPM · ${clip.piece.beatsPerBar ?? 4} beats per bar`,
    /^\d+(?:\.\d)? s$/,
  ]);
  expect(workers.some((url) => url.includes('analysis'))).toBe(true);

  // Every request is a GET for the app's own page or build output; none carries data.
  expect(sockets).toEqual([]);
  for (const request of requests) {
    const url = new URL(request.url);
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, request.url).toBe(origin);
    expect(request.method, request.url).toBe('GET');
    expect(request.body, request.url).toBe(false);
    expect(url.pathname, request.url).toMatch(/^\/(?:$|favicon\.svg$|assets\/|models\/)/);
  }
  // After the page loaded, the only fetches are the workers' scripts and, where the melody runs,
  // its model; the player reads the file from a local blob: URL.
  const later = requests
    .slice(loaded)
    .map((request) => new URL(request.url))
    .filter((url) => url.protocol !== 'blob:')
    .map((url) => url.pathname);
  // Seeing that fetch also shows the listener catches worker requests.
  expect(later.length).toBeGreaterThan(0);
  for (const path of later)
    expect(path).toMatch(
      /^\/(?:assets\/(?:analysis|melody)\.worker-[\w-]+\.js|models\/basic-pitch\/(?:model\.json|group1-shard1of1\.bin))$/,
    );
});

test('a dropped clip is analysed', async ({ page }) => {
  await page.goto('/');
  await dropFile(page, `${clip.piece.id}.wav`, 'audio/wav', clip.wav);
  await expect(page.getByRole('progressbar', { name: 'Progress' })).toBeVisible();
  await expect(
    page.getByRole('status', { name: 'Analysis results' }).getByRole('definition').first(),
  ).toHaveText(/^G major/, { timeout: 30_000 });
});

test('a dropped file that is not audio is refused in plain words', async ({ page }) => {
  await page.goto('/');
  await dropFile(page, 'notes.txt', 'text/plain', Buffer.from('not music'));
  await expect(page.getByRole('alert')).toHaveText(
    "notes.txt doesn't look like an audio, MIDI or MusicXML file. Try a WAV, MP3, M4A, FLAC, OGG, MIDI or MusicXML file.",
  );
});

test('a damaged audio file gets a plain decode error', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: 'broken.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('RIFF garbage that is not a wave file at all'),
  });
  await expect(page.getByRole('alert')).toContainText("couldn't read the audio in broken.wav");
  // The picker still works afterwards.
  await expect(page.getByLabel('Audio or score file')).toBeEnabled();
});

test('the chord timeline shows chords with numerals, and a click moves the playhead', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });

  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  await expect(timeline).toBeVisible({ timeout: 30_000 });
  // The clip loops I–V–vi–IV in G major: G, D, Em, C.
  const blocks = timeline.getByRole('list', { name: 'Chords' }).getByRole('button');
  expect(await blocks.count()).toBeGreaterThanOrEqual(8);
  for (const [name, numeral] of [
    ['G', 'I'],
    ['D', 'V'],
    ['Em', 'vi'],
    ['C', 'IV'],
  ]) {
    await expect(
      blocks.filter({ has: page.locator('.chord-name', { hasText: new RegExp(`^${name}$`) }) }),
    ).not.toHaveCount(0);
    await expect(
      blocks.filter({
        has: page.locator('.chord-numeral', { hasText: new RegExp(`^${numeral}$`) }),
      }),
    ).not.toHaveCount(0);
  }
  // Inside the loop V → vi is part of the pattern, not a deceptive cadence; IV → I counts where
  // a detected section ends on the I.
  const cadences = timeline.getByRole('list', { name: 'Cadences' }).getByRole('listitem');
  await expect(cadences.filter({ hasText: 'plagal' })).not.toHaveCount(0);
  await expect(cadences.filter({ hasText: 'deceptive' })).toHaveCount(0);

  // One key all through: no key strip.
  await expect(timeline.getByRole('list', { name: 'Keys' })).toHaveCount(0);

  // The audio plays from a local object URL.
  const audio = timeline.locator('audio');
  await expect(audio).toHaveAttribute('src', /^blob:/);

  const target = blocks.nth(5);
  await target.click();
  await expect(target).toHaveAttribute('aria-current', 'true');
  await expect(blocks.and(page.locator('[aria-current]'))).toHaveCount(1);
  const playhead = timeline.locator('.playhead');
  await expect(async () => {
    const block = await target.boundingBox();
    const head = await playhead.boundingBox();
    expect(block && head && Math.abs(head.x + head.width / 2 - block.x)).toBeLessThan(3);
  }).toPass();
  const seconds = await audio.evaluate((element: { currentTime: number }) => element.currentTime);
  expect(seconds).toBeGreaterThan(0);
});

test('chords and the key are shaded by confidence, with a plain hint when unsure', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });

  // The clip loops I–V–vi–IV in G: every chord is diatonic in E minor too, so the relative key
  // fits almost as well and the header names it.
  const header = page.getByRole('status', { name: 'Analysis results' });
  const key = header.getByRole('definition').first();
  await expect(key).toHaveAttribute('data-confidence', 'low', { timeout: 30_000 });
  await expect(key).toHaveText(
    'G major uncertain: E minor (the relative minor, with the same notes) fits almost as well',
  );

  // Every chord carries a level, and its tooltip says it in words.
  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const blocks = timeline.getByRole('list', { name: 'Chords' }).getByRole('button');
  const levels = await blocks.evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('data-confidence')),
  );
  expect(levels.length).toBeGreaterThan(0);
  for (const level of levels) expect(['high', 'medium', 'low']).toContain(level);
  expect(levels.filter((level) => level !== 'low').length).toBeGreaterThan(levels.length / 2);
  await expect(blocks.first()).toHaveAttribute('title', /· (?:clear|fairly clear) match$|unsure/);

  // Unsure chords are named as such for screen readers, and the legend explains the fading
  // exactly when some chord is unsure.
  const unsure = levels.filter((level) => level === 'low').length;
  await expect(blocks.filter({ hasText: '(uncertain)' })).toHaveCount(unsure);
  await expect(
    timeline.getByText(/another chord fits almost as well, so check them by ear/),
  ).toHaveCount(unsure > 0 ? 1 : 0);
});

test('a chord can be corrected from the keyboard, and numerals and cadences follow', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });

  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const blocks = timeline.getByRole('list', { name: 'Chords' }).getByRole('button');
  await expect(blocks.first()).toBeVisible({ timeout: 30_000 });
  const authentic = timeline
    .getByRole('list', { name: 'Cadences' })
    .getByRole('listitem')
    .filter({ hasText: 'authentic' });
  // The I–V–vi–IV loop has no V → I.
  await expect(authentic).toHaveCount(0);

  // An Em (vi) right after a D (V): making it G turns the V–vi into an authentic V–I.
  const names = await blocks.locator('.chord-name').allTextContents();
  const index = names.findIndex((name, i) => name === 'Em' && names[i - 1] === 'D');
  expect(index).toBeGreaterThan(0);
  const target = blocks.nth(index);
  await expect(target.locator('.chord-numeral')).toHaveText('vi');

  // The chord list is one tab stop; arrows move along it, Enter seeks and selects.
  await blocks.first().focus();
  await expect(blocks.and(page.locator('[tabindex="0"]'))).toHaveCount(1);
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowRight');
  await expect(target).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(target).toHaveAttribute('aria-pressed', 'true');
  await expect(target).toHaveAttribute('aria-current', 'true');

  const editor = timeline.getByRole('form', { name: /^Edit chord at / });
  await expect(editor).toBeVisible();
  await expect(timeline.locator('.chord-editor-summary')).toHaveText(/: Em \(vi\) · as detected$/);
  // Roots are spelled by their numeral in G major, as the timeline spells chords: bII is Ab, bIII
  // Bb, #IV C#, bVI Eb.
  await expect(editor.getByLabel('Root').locator('option')).toHaveText([
    'C',
    'C#',
    'D',
    'Eb',
    'E',
    'F',
    'F#',
    'G',
    'Ab',
    'A',
    'Bb',
    'B',
  ]);
  await editor.getByLabel('Root').selectOption({ label: 'G' });
  await editor.getByLabel('Quality').selectOption({ label: 'Major' });
  await editor.getByLabel('Root').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(editor.getByRole('button', { name: 'Apply' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(target.locator('.chord-name')).toHaveText('G');
  await expect(target.locator('.chord-numeral')).toHaveText('I');
  await expect(editor.getByRole('button', { name: 'Apply' })).toBeFocused();
  await expect(target).toHaveAttribute('data-source', 'user');
  await expect(target).toHaveAttribute('data-confidence', 'high');
  await expect(target).toContainText('(set by you)');
  await expect(authentic).toHaveCount(1);
  await expect(timeline.locator('.chord-editor-summary')).toHaveText(
    /: G \(I\) · set by you, detected Em$/,
  );
  await expect(blocks.and(page.locator('[data-source="user"]'))).toHaveCount(1);

  // Undo puts the detected chord back.
  await timeline.getByRole('button', { name: 'Undo last change' }).click();
  await expect(target.locator('.chord-numeral')).toHaveText('vi');
  await expect(target).toHaveAttribute('data-source', 'detected');
  await expect(authentic).toHaveCount(0);
  await expect(timeline.getByRole('button', { name: 'Undo last change' })).toHaveCount(0);

  // So does "Reset to detected"; "No chord" drops the numeral.
  await editor.getByLabel('Quality').selectOption({ label: 'No chord' });
  await expect(editor.getByLabel('Root')).toBeDisabled();
  await editor.getByRole('button', { name: 'Apply' }).click();
  await expect(target.locator('.chord-name')).toHaveText('N.C.');
  await expect(target.locator('.chord-numeral')).toHaveText(/^\s*$/);
  await editor.getByRole('button', { name: 'Reset to detected' }).click();
  await expect(target.locator('.chord-name')).toHaveText('Em');
  await expect(target.locator('.chord-numeral')).toHaveText('vi');
  await expect(editor.getByLabel('Quality')).toBeFocused();
  await expect(editor.getByLabel('Quality')).toHaveValue('min');

  // Escape closes the editor and gives focus back to the chord.
  await editor.getByLabel('Quality').focus();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(target).toBeFocused();
  await expect(target).toHaveAttribute('aria-pressed', 'false');
});

test('explanations describe the harmony, jump to their chords and follow a correction', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });

  const panel = page.getByRole('region', { name: 'What the harmony is doing' });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  const items = panel.getByRole('listitem');
  // The I–V–vi–IV loop in G: the key and the plagal IV–I where a section ends; the V–vi inside
  // the loop is no cadence. The key is marked low, so everything counted from it says it is
  // tentative.
  await expect(items.first()).toContainText('Key: G major');
  await expect(items.first()).toContainText(
    'E minor (the relative minor, with the same notes) fits almost as well.',
  );
  await expect(items.first()).toContainText('G major is home.');
  await expect(items.filter({ hasText: 'Deceptive cadence' })).toHaveCount(0);
  const plagal = items.filter({ hasText: 'Plagal cadence: IV–I' });
  await expect(plagal).toHaveCount(1);
  await expect(plagal).toContainText('IV to I (C to G): a gentle close with no leading tone');
  await expect(plagal).toHaveAttribute('data-tentative', 'key');
  await expect(plagal).toContainText('Tentative: the key is uncertain');

  // Its title seeks to the IV and highlights both chords of the cadence.
  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const blocks = timeline.getByRole('list', { name: 'Chords' }).getByRole('button');
  const title = plagal.locator('button.explanation-title');
  await expect(title).toHaveText(/^Plagal cadence: IV–I at \d:\d\d$/);
  await title.click();
  await expect(title).toHaveAttribute('aria-pressed', 'true');
  const current = blocks.and(page.locator('[aria-current]'));
  await expect(current).toHaveCount(1);
  await expect(current.locator('.chord-name')).toHaveText('C');
  const linked = blocks.and(page.locator('[data-linked]'));
  await expect(linked.locator('.chord-name')).toHaveText(['C', 'G']);
  const seconds = await timeline
    .locator('audio')
    .evaluate((element: { currentTime: number }) => element.currentTime);
  expect(seconds).toBeGreaterThan(0);

  // A later place moves the highlight there.
  const later = plagal.locator('.explanation-places').getByRole('button').first();
  await later.click();
  await expect(later).toHaveAttribute('aria-pressed', 'true');
  await expect(title).toHaveAttribute('aria-pressed', 'false');
  await expect(linked.locator('.chord-name')).toHaveText(['C', 'G']);
  expect(
    await timeline
      .locator('audio')
      .evaluate((element: { currentTime: number }) => element.currentTime),
  ).toBeGreaterThan(seconds);

  // Correcting an Em after a D to G turns that V–vi into an authentic V–I, and the panel follows.
  await expect(items.filter({ hasText: 'Authentic cadence' })).toHaveCount(0);
  const names = await blocks.locator('.chord-name').allTextContents();
  const index = names.findIndex((name, i) => name === 'Em' && names[i - 1] === 'D');
  expect(index).toBeGreaterThan(0);
  await blocks.nth(index).click();
  const editor = timeline.getByRole('form', { name: /^Edit chord at / });
  await editor.getByLabel('Root').selectOption({ label: 'G' });
  await editor.getByLabel('Quality').selectOption({ label: 'Major' });
  await editor.getByRole('button', { name: 'Apply' }).click();
  const authentic = items.filter({ hasText: 'Authentic cadence: V–I' });
  await expect(authentic).toHaveCount(1);
  await expect(authentic).toContainText('V to I (D to G): the strongest way to end a phrase.');
});

test('a correction that repeats the chord before it reads as one held chord', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });

  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const blocks = timeline.getByRole('list', { name: 'Chords' }).getByRole('button');
  await expect(blocks.first()).toBeVisible({ timeout: 30_000 });
  const names = await blocks.locator('.chord-name').allTextContents();
  const index = names.findIndex((name, i) => name === 'Em' && names[i - 1] === 'D');
  expect(index).toBeGreaterThan(0);
  const target = blocks.nth(index);

  // Em (vi) after D (V) set to D: one V held over both blocks.
  await target.click();
  const editor = timeline.getByRole('form', { name: /^Edit chord at / });
  await editor.getByLabel('Root').selectOption({ label: 'D' });
  await editor.getByLabel('Quality').selectOption({ label: 'Major' });
  await editor.getByRole('button', { name: 'Apply' }).click();

  await expect(target.locator('.chord-name')).toHaveText('D');
  await expect(target).toHaveAttribute('data-continues', 'true');
  await expect(target.locator('.chord-numeral')).toHaveText(' ');
  await expect(target).toContainText('(held)');
  await expect(blocks.nth(index - 1).locator('.chord-numeral')).toHaveText('V');
});

test('the key can be corrected, and is offered when corrected chords point elsewhere', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });

  const header = page.getByRole('status', { name: 'Analysis results' });
  const key = header.getByRole('definition').first();
  await expect(key).toHaveText(/^G major/, { timeout: 30_000 });
  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const blocks = timeline.getByRole('list', { name: 'Chords' }).getByRole('button');
  const names = await blocks.locator('.chord-name').allTextContents();
  const em = names.findIndex((name, i) => name === 'Em' && names[i - 1] === 'D');
  expect(em).toBeGreaterThan(0);

  // Set the key to E minor: Em becomes i, and the key reads as set by you, with no warning.
  await page.getByRole('button', { name: 'Change key' }).click();
  const editor = page.getByRole('form', { name: 'Edit key' });
  await editor.getByLabel('Tonic').selectOption({ label: 'E' });
  await editor.getByLabel('Mode').selectOption('minor');
  await editor.getByRole('button', { name: 'Apply' }).click();
  await expect(editor).toBeHidden();
  await expect(key).toHaveText('E minor set by you');
  await expect(key).toHaveAttribute('data-source', 'user');
  await expect(blocks.nth(em).locator('.chord-numeral')).toHaveText('i');
  await expect(page.locator('.explanation-title').first()).toContainText('Key: E minor');

  // Undo puts the detected key back.
  await timeline.getByRole('button', { name: 'Undo last change' }).click();
  await expect(key).toHaveText(/^G major uncertain/);
  await expect(blocks.nth(em).locator('.chord-numeral')).toHaveText('vi');

  // Correct D to F and Em to Am: F is outside G major, both are in C major, so C is offered.
  const correct = async (index: number, root: string, quality: string) => {
    await blocks.nth(index).click();
    const form = timeline.getByRole('form', { name: /^Edit chord at / });
    await form.getByLabel('Root').selectOption({ label: root });
    await form.getByLabel('Quality').selectOption({ label: quality });
    await form.getByRole('button', { name: 'Apply' }).click();
  };
  await correct(em - 1, 'F', 'Major');
  await expect(page.locator('.key-suggestion')).toHaveCount(0);
  await correct(em, 'A', 'Minor');
  await expect(page.locator('.key-suggestion')).toHaveText(
    'Your corrected chords fit C major better than G major. Use C major',
  );
  await page.getByRole('button', { name: 'Use C major' }).click();
  await expect(key).toHaveText('C major set by you');
  await expect(page.locator('.key-suggestion')).toHaveCount(0);
  await expect(blocks.nth(em).locator('.chord-numeral')).toHaveText('vi');
  await expect(blocks.nth(em - 1).locator('.chord-numeral')).toHaveText('IV');
});

test('the key strip maps the keys over time and opens their explanations', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${modulation.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: modulation.wav,
  });

  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const keys = timeline.getByRole('list', { name: 'Keys' }).getByRole('button');
  await expect(keys.first()).toBeVisible({ timeout: 30_000 });
  // C major, then G major through a pivot chord: the dominant key.
  await expect(keys).toHaveCount(2);
  await expect(keys.first()).toHaveText('C major');
  await expect(keys.last()).toHaveText('G majordominant');
  await expect(keys.last()).toHaveAccessibleName(
    /^G major from 0:\d\d to 0:\d\d, the dominant key of C major/,
  );
  await expect(timeline).toContainText('click a key to read about it');

  // A key opens its explanation, seeks to where the key starts and is marked as shown.
  const panel = page.getByRole('region', { name: 'What the harmony is doing' });
  const change = panel.getByRole('listitem').filter({ hasText: 'Key change to G major' });
  await expect(change).toContainText('the dominant key, a fifth above C major');
  await keys.last().click();
  await expect(keys.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(keys.first()).toHaveAttribute('aria-pressed', 'false');
  await expect(change.locator('button.explanation-title')).toHaveAttribute('aria-pressed', 'true');
  await expect(change).toBeInViewport();
  const seconds = await timeline
    .locator('audio')
    .evaluate((element: { currentTime: number }) => element.currentTime);
  expect(seconds).toBeGreaterThan(5);
  await expect(keys.last()).toHaveAttribute('aria-current', 'true');

  // The other way round: the home key's explanation marks its band.
  await panel
    .getByRole('listitem')
    .filter({ hasText: 'Key: C major' })
    .locator('button.explanation-title')
    .click();
  await expect(keys.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(keys.last()).toHaveAttribute('aria-pressed', 'false');
});

test('a MIDI file is analysed from its notes and plays them back', async ({ page, context }) => {
  const midi = renderMidiClip('pop-01-g-axis');
  const fetched: string[] = [];
  context.on('request', (request) => fetched.push(request.url()));
  await page.goto('/');
  const loaded = fetched.length;
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${midi.piece.id}.mid`,
    mimeType: 'audio/midi',
    buffer: midi.midi,
  });

  const header = page.getByRole('status', { name: 'Analysis results' });
  await expect(header).toBeVisible({ timeout: 30_000 });
  await expect(header.getByRole('heading')).toHaveText(`${midi.piece.id}.mid`);
  await expect(header.getByRole('definition')).toHaveText([
    /^G major/,
    `${midi.piece.bpm} BPM · ${midi.piece.beatsPerBar ?? 4} beats per bar`,
    /^\d+(?:\.\d)? s$/,
  ]);

  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const names = timeline.getByRole('list', { name: 'Chords' }).locator('.chord-name');
  await expect(names.first()).toHaveText('G');
  expect(await names.allTextContents()).toEqual(expect.arrayContaining(['G', 'D', 'Em', 'C']));
  // The notes are rendered on the device to a WAV the player reads from a blob: URL.
  const audio = timeline.locator('audio');
  await expect(audio).toHaveAttribute('src', /^blob:/);
  await expect
    .poll(() => audio.evaluate((element: { duration: number }) => element.duration))
    .toBeGreaterThan(30);
  for (const url of fetched.slice(loaded)) {
    if (url.startsWith('blob:')) continue;
    expect(new URL(url).pathname).toMatch(/^\/assets\/analysis\.worker-[\w-]+\.js$/);
  }
});

test('a damaged MIDI file gets a plain message', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: 'broken.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from('MThd but not really a MIDI file'),
  });
  await expect(page.getByRole('alert')).toContainText(
    "broken.mid couldn't be read as a MIDI file.",
  );
  await expect(page.getByLabel('Audio or score file')).toBeEnabled();
});

test('a MusicXML score is analysed from its notes and plays them back', async ({ page }) => {
  const score = renderMusicXmlClip('pop-01-g-axis');
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${score.piece.id}.musicxml`,
    mimeType: 'application/vnd.recordare.musicxml+xml',
    buffer: score.xml,
  });

  const header = page.getByRole('status', { name: 'Analysis results' });
  await expect(header).toBeVisible({ timeout: 30_000 });
  await expect(header.getByRole('definition')).toHaveText([
    /^G major/,
    `${score.piece.bpm} BPM · ${score.piece.beatsPerBar ?? 4} beats per bar`,
    /^\d+(?:\.\d)? s$/,
  ]);
  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const names = timeline.getByRole('list', { name: 'Chords' }).locator('.chord-name');
  await expect(names.first()).toHaveText('G');
  expect(await names.allTextContents()).toEqual(expect.arrayContaining(['G', 'D', 'Em', 'C']));
  await expect(timeline.locator('audio')).toHaveAttribute('src', /^blob:/);
});

/** How many measures the first part of a MusicXML score writes. */
const measures = (xml: Buffer) =>
  xml
    .toString()
    .split('</part>')[0]
    ?.match(/<measure /g)?.length;

test('a MusicXML score with repeats is analysed and played as written out', async ({ page }) => {
  const results = async (xml: Buffer) => {
    await page.goto('/');
    await page.getByLabel('Audio or score file').setInputFiles({
      name: 'song.musicxml',
      mimeType: 'application/vnd.recordare.musicxml+xml',
      buffer: xml,
    });
    const header = page.getByRole('status', { name: 'Analysis results' });
    await expect(header).toBeVisible({ timeout: 30_000 });
    const timeline = page.getByRole('region', { name: 'Chord timeline' });
    await expect(timeline.locator('audio')).toHaveAttribute('src', /^blob:/);
    return {
      header: await header.getByRole('definition').allTextContents(),
      chords: await timeline
        .getByRole('list', { name: 'Chords' })
        .locator('.chord-name')
        .allTextContents(),
    };
  };
  const plain = renderMusicXmlClip('pop-01-g-axis');
  const folded = renderMusicXmlClip('pop-01-g-axis', true);
  expect(folded.xml.toString()).toContain('<repeat direction="backward"/>');
  expect(measures(folded.xml)).toBeLessThan(measures(plain.xml) ?? 0);

  const written = await results(plain.xml);
  expect(written.chords.length).toBeGreaterThanOrEqual(8);
  expect(await results(folded.xml)).toEqual(written);
});

/** An .mxl as notation programs write it: mimetype stored first, then the container, then the score. */
async function mxl(score: Buffer, { encrypted = false } = {}) {
  const container =
    '<?xml version="1.0" encoding="UTF-8"?><container><rootfiles>' +
    '<rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>' +
    '</rootfiles></container>';
  const zip = await writeZip([
    { name: 'mimetype', data: 'application/vnd.recordare.musicxml', method: 'store' },
    { name: 'META-INF/container.xml', data: container },
    { name: 'score.musicxml', data: new Uint8Array(score), encrypted },
  ]);
  return Buffer.from(zip);
}

test('a compressed MusicXML score (.mxl) is analysed and plays back', async ({ page }) => {
  const score = renderMusicXmlClip('pop-01-g-axis');
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${score.piece.id}.mxl`,
    mimeType: 'application/vnd.recordare.musicxml',
    buffer: await mxl(score.xml),
  });

  const header = page.getByRole('status', { name: 'Analysis results' });
  await expect(header).toBeVisible({ timeout: 30_000 });
  await expect(header.getByRole('definition')).toHaveText([
    /^G major/,
    `${score.piece.bpm} BPM · ${score.piece.beatsPerBar ?? 4} beats per bar`,
    /^\d+(?:\.\d)? s$/,
  ]);
  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  const names = timeline.getByRole('list', { name: 'Chords' }).locator('.chord-name');
  await expect(names.first()).toHaveText('G');
  expect(await names.allTextContents()).toEqual(expect.arrayContaining(['G', 'D', 'Em', 'C']));
  await expect(timeline.locator('audio')).toHaveAttribute('src', /^blob:/);
});

test('broken MusicXML files, plain and compressed, get plain messages', async ({ page }) => {
  await page.goto('/');
  const input = page.getByLabel('Audio or score file');
  const alert = page.getByRole('alert');
  await input.setInputFiles({
    name: 'broken.musicxml',
    mimeType: 'application/vnd.recordare.musicxml+xml',
    buffer: Buffer.from('<score-partwise><part id="P1">'),
  });
  await expect(alert).toContainText("broken.musicxml couldn't be read as a MusicXML file.");
  await expect(input).toBeEnabled();

  await input.setInputFiles({
    name: 'song.mxl',
    mimeType: 'application/vnd.recordare.musicxml',
    buffer: Buffer.from([0x50, 0x4b, 3, 4]),
  });
  await expect(alert).toHaveText(
    "song.mxl couldn't be read as a MusicXML file. The archive is damaged or incomplete.",
  );
  await expect(input).toBeEnabled();

  const score = renderMusicXmlClip('pop-01-g-axis');
  await input.setInputFiles({
    name: 'locked.mxl',
    mimeType: '',
    buffer: await mxl(score.xml, { encrypted: true }),
  });
  await expect(alert).toHaveText(
    "locked.mxl couldn't be read as a MusicXML file. The archive is password-protected, which can’t be read. Save it again without a password.",
  );
});

test('the chords print as a chart and download as MIDI, made on the device', async ({
  page,
  context,
}) => {
  const fetched: string[] = [];
  context.on('request', (request) => fetched.push(request.url()));
  await page.goto('/');
  await page.getByLabel('Audio or score file').setInputFiles({
    name: `${clip.piece.id}.wav`,
    mimeType: 'audio/wav',
    buffer: clip.wav,
  });
  const exports = page.getByRole('group', { name: 'Export' });
  await expect(exports).toBeVisible({ timeout: 30_000 });
  const loaded = fetched.length;

  // On screen the chart is hidden; printed, it is all there is.
  const chart = page.getByRole('region', { name: 'Chord chart' });
  await expect(chart).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(chart).toBeVisible();
  await expect(page.getByRole('region', { name: 'Chord timeline' })).toBeHidden();
  await expect(chart.getByRole('heading', { level: 2 })).toHaveText(`${clip.piece.id}.wav`);
  await expect(chart.locator('header p')).toContainText('G major');
  await expect(chart.locator('header p')).toContainText(`${clip.piece.bpm} BPM`);
  const names = await chart.locator('.chart-chord').allTextContents();
  expect(names.map((n) => n.replace(/[?*]$/, ''))).toEqual(
    expect.arrayContaining(['G', 'D', 'Em', 'C']),
  );
  await expect(chart.locator('.chart-numeral', { hasText: /^vi$/ }).first()).toBeVisible();
  // With detected bars the chart reads bar by bar, four to a line.
  const bars = chart.locator('.chart-bar');
  expect(await bars.count()).toBeGreaterThanOrEqual(8);
  await expect(chart.locator('.chart-bar[data-bar="1"]')).toBeVisible();
  await expect(chart.locator('.chart-bars').first()).toHaveCSS(
    'grid-template-columns',
    /^\S+ \S+ \S+ \S+$/,
  );
  await page.emulateMedia({ media: 'screen' });
  await expect(chart).toBeHidden();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    exports.getByRole('button', { name: 'Download chords as MIDI' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`${clip.piece.id}-chords.mid`);
  const path = await download.path();
  const score = readMidi(await readFile(path));
  // Block chords of G, D, Em and C: pitch classes of G major's I, V, vi and IV.
  const classes = new Set(score.notes.map((n) => n.pitch % 12));
  for (const pc of [7, 11, 2, 6, 4, 0]) expect(classes).toContain(pc);
  expect(score.notes.length).toBeGreaterThan(40);
  // Nothing was fetched to make either export.
  expect(fetched.slice(loaded).filter((url) => !url.startsWith('blob:'))).toEqual([]);
});
