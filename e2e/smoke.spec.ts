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

  // The file's outline is drawn behind the page, as decoration only.
  const backdrop = page.locator('.backdrop');
  await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
  await expect(backdrop.locator('canvas')).toHaveCount(4);
  await expect(backdrop).toHaveCSS('pointer-events', 'none');

  // The opening chords, in order, with their numerals.
  const chords = page.locator('.chord .chord-name');
  await expect(chords.first()).toHaveText('Bb');
  await expect(page.locator('.chord .chord-numeral').first()).toHaveText('I');
  expect(await chords.count()).toBeGreaterThanOrEqual(12);

  // The form: the progression is played twice, so two A sections; clicking the second seeks to it.
  const sections = page.getByRole('list', { name: 'Sections' }).locator('button.section');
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
  await editor.getByRole('radiogroup', { name: 'Beats per bar' }).getByLabel('3').check();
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

// Loops on the sample: a section loop wraps playback, Escape clears it, and a Shift+click on a
// chord loops whole bars.
test('the sample loops a section and a chord', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByRole('status', { name: 'Analysis results' })).toBeVisible({
    timeout: 30_000,
  });

  const practice = page.getByRole('group', { name: 'Practice' });
  const status = practice.locator('.practice-loop');
  const layer = page.locator('.timeline-loop');
  const audio = page.locator('.timeline audio');
  const currentTime = () =>
    audio.evaluate((element: { currentTime: number }) => element.currentTime);

  await page.getByRole('button', { name: 'Loop section A (2)' }).click();
  await expect(status).toHaveText(/^Looping A \(2\), 0:1[5-7]–0:3\d$/);
  await expect(layer).toBeVisible();
  await expect(practice.getByRole('button', { name: 'Clear loop' })).toBeVisible();
  const start = Number(await layer.getAttribute('data-start'));
  const end = Number(await layer.getAttribute('data-end'));
  expect(await currentTime()).toBeCloseTo(start, 1);

  // Half a second before the end, play for 1.5 s: playback wraps and stays in the section.
  await audio.evaluate((element: { currentTime: number }, to: number) => {
    element.currentTime = to;
  }, end - 0.5);
  await practice.getByRole('button', { name: 'Play' }).click();
  await page.waitForTimeout(1_500);
  const now = await currentTime();
  expect(now).toBeGreaterThanOrEqual(start - 0.05);
  expect(now).toBeLessThan(end);
  await expect(status).toHaveText(/^Looping A \(2\)/);

  await page.keyboard.press('Escape');
  await expect(status).toHaveText('');
  await expect(layer).toHaveCount(0);
  await practice.getByRole('button', { name: 'Pause' }).click();

  // Shift+click a chord with none selected: a loop of that chord's bar, on the bar lines.
  await page
    .locator('.chord')
    .nth(3)
    .click({ modifiers: ['Shift'] });
  await expect(status).toHaveText(/^Looping \S+, /);
  await expect(page.locator('.chord[aria-pressed="true"]')).toHaveCount(0);
  const box = await layer.boundingBox();
  const bars: number[] = [];
  for (const line of await page.locator('.timeline-bars .bar-line').all()) {
    const lineBox = await line.boundingBox();
    if (lineBox) bars.push(lineBox.x);
  }
  expect(box).not.toBeNull();
  const nearBar = (x: number) => bars.some((left) => Math.abs(left - x) < 1.5);
  expect(nearBar(box?.x ?? Number.NaN)).toBe(true);
  expect(nearBar((box?.x ?? Number.NaN) + (box?.width ?? 0))).toBe(true);

  // Shift+Enter from the keyboard: from the selected chord through the focused one.
  await page.locator('.chord').nth(1).click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+Enter');
  await expect(status).toHaveText(/^Looping \S+ to \S+, /);
  await practice.getByRole('button', { name: 'Clear loop' }).click();
  await expect(layer).toHaveCount(0);
});

// Slow down on the sample: the slider sets the element's rate at the recording's pitch, the clock
// shows the speed, playback runs at that speed, a loop still wraps, and the browser's own speed
// menu stays in step.
test('the sample plays at half speed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByRole('status', { name: 'Analysis results' })).toBeVisible({
    timeout: 30_000,
  });

  const practice = page.getByRole('group', { name: 'Practice' });
  const clock = practice.locator('.practice-clock');
  const speed = practice.getByRole('slider', { name: 'Speed' });
  const audio = page.locator('.timeline audio');
  const media = () =>
    audio.evaluate(
      (element: { currentTime: number; playbackRate: number; preservesPitch: boolean }) => ({
        time: element.currentTime,
        rate: element.playbackRate,
        pitch: element.preservesPitch,
      }),
    );

  await expect(speed).toHaveValue('100');
  await expect(practice.getByRole('button', { name: '100%' })).toBeDisabled();
  await speed.fill('50');
  await expect(practice.locator('output')).toHaveText('50%');
  await expect(clock).toHaveText(/^0:00 \/ 0:3\d · 50%$/);
  expect(await media()).toMatchObject({ rate: 0.5, pitch: true });

  // Two seconds of playing move the clock about one second. Measure from the clock's first
  // movement: output can take a few hundred milliseconds to start after Play.
  await practice.getByRole('button', { name: 'Play' }).click();
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(async () => (await media()).time).toBeGreaterThan(0.05);
  const from = (await media()).time;
  await page.waitForTimeout(2_000);
  const advanced = (await media()).time - from;
  expect(advanced).toBeGreaterThanOrEqual(0.8);
  expect(advanced).toBeLessThanOrEqual(1.2);
  await practice.getByRole('button', { name: 'Pause' }).click();

  // A loop still wraps at half speed: 0.3 s before its end, 1.5 s of playing is 0.75 s of audio.
  await page.getByRole('button', { name: 'Loop section A (2)' }).click();
  const layer = page.locator('.timeline-loop');
  const start = Number(await layer.getAttribute('data-start'));
  const end = Number(await layer.getAttribute('data-end'));
  await audio.evaluate((element: { currentTime: number }, to: number) => {
    element.currentTime = to;
  }, end - 0.3);
  await practice.getByRole('button', { name: 'Play' }).click();
  await page.waitForTimeout(1_500);
  const now = (await media()).time;
  expect(now).toBeGreaterThanOrEqual(start - 0.05);
  expect(now).toBeLessThan(start + 1);
  await practice.getByRole('button', { name: 'Pause' }).click();

  // A rate from the browser's own menu: the clock shows it, the slider sits at its top.
  await audio.evaluate((element: { playbackRate: number }) => {
    element.playbackRate = 2;
  });
  await expect(clock).toHaveText(/ · 200%$/);
  await expect(speed).toHaveValue('100');
  await practice.getByRole('button', { name: '100%' }).click();
  await expect(clock).toHaveText(/^\d:\d\d \/ 0:3\d$/);
  expect((await media()).rate).toBe(1);
});

/** Records every oscillator start as `[when, context.currentTime at the call, frequency]`. */
const RECORD_STARTS = `
  window.__starts = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when = 0) {
    window.__starts.push([when, this.context.currentTime, this.frequency.value]);
    return start.call(this, when);
  };
`;

type Start = [when: number, now: number, frequency: number];

/**
 * The engine clamps starts to the context time read at the top of its tick; the audio thread can
 * move that clock on by a render quantum or two (2.7 ms each at 48 kHz) before `start()` runs.
 * A start that little in the past plays at once, so it counts as on time.
 */
const SCHEDULE_SLACK = 0.012;

const median = (values: readonly number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
};

/** Seconds between consecutive scheduled starts. */
const gaps = (list: readonly Start[]) =>
  list.slice(1).map(([when], index) => when - (list[index]?.[0] ?? 0));

// The click track on the sample: one click per beat, scheduled ahead and never in the past,
// spaced twice as far apart at half speed, and still clicking after a loop wraps.
test('the sample plays a click on the beats', async ({ page }) => {
  await page.addInitScript(RECORD_STARTS);
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const results = page.getByRole('status', { name: 'Analysis results' });
  await expect(results).toBeVisible({ timeout: 30_000 });
  const bpm = Number(/(\d+) BPM/.exec((await results.textContent()) ?? '')?.[1]);
  expect(bpm).toBeGreaterThan(60);

  const practice = page.getByRole('group', { name: 'Practice' });
  const toggle = practice.getByRole('button', { name: 'Click', exact: true });
  const play = practice.getByRole('button', { name: 'Play' });
  const pause = practice.getByRole('button', { name: 'Pause' });
  const starts = () => page.evaluate('window.__starts') as Promise<Start[]>;
  const clear = () => page.evaluate('window.__starts.length = 0');

  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  // Three seconds of playing: about as many clicks as beats, each scheduled at or after the call.
  await play.click();
  await page.waitForTimeout(3_000);
  await pause.click();
  const normal = await starts();
  // The scheduler looks 0.2 s ahead, so a few more beats than the three seconds hold are due.
  const expected = (3.2 * bpm) / 60;
  expect(normal.length).toBeGreaterThanOrEqual(Math.floor(expected) - 1);
  expect(normal.length).toBeLessThanOrEqual(Math.ceil(expected) + 1);
  for (const [when, now] of normal) expect(when).toBeGreaterThanOrEqual(now - SCHEDULE_SLACK);
  expect(normal.some(([, , frequency]) => frequency === 1500)).toBe(true);
  const normalGap = median(gaps(normal));
  expect(normalGap).toBeCloseTo(60 / bpm, 1);

  // Half speed: twice the gap.
  await clear();
  await practice.getByRole('slider', { name: 'Speed' }).fill('50');
  await play.click();
  await page.waitForTimeout(3_000);
  await pause.click();
  const ratio = median(gaps(await starts())) / normalGap;
  expect(ratio).toBeGreaterThanOrEqual(1.9);
  expect(ratio).toBeLessThanOrEqual(2.1);
  await practice.getByRole('button', { name: '100%' }).click();

  // A one-bar loop: clicks go on past one loop length.
  await page
    .locator('.chord')
    .nth(3)
    .click({ modifiers: ['Shift'] });
  const layer = page.locator('.timeline-loop');
  const length =
    Number(await layer.getAttribute('data-end')) - Number(await layer.getAttribute('data-start'));
  await clear();
  await play.click();
  await page.waitForTimeout((length + 1.5) * 1000);
  await pause.click();
  const looped = await starts();
  const first = looped[0]?.[0] ?? Number.NaN;
  expect(looped.some(([when]) => when > first + length + 0.2)).toBe(true);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The pitch class of a chord name's root: "Bb7" → 10. */
function rootOf(name: string): number {
  const [, letter = 'C', accidental = ''] = /^([A-G])([b#]?)/.exec(name) ?? [];
  const shift = accidental === 'b' ? -1 : accidental === '#' ? 1 : 0;
  return ((PITCH_CLASS[letter] ?? 0) + shift + 12) % 12;
}

/** The pitch class of a frequency. */
const pitchClassOf = (hz: number) => (Math.round(69 + 12 * Math.log2(hz / 440)) + 1200) % 12;

/** The voices of the first strike: the starts scheduled at the earliest time. */
function firstStrike(list: readonly Start[]): Start[] {
  const voices = list.filter(([, , hz]) => hz !== 1000 && hz !== 1500);
  const first = Math.min(...voices.map(([when]) => when));
  return voices.filter(([when]) => Math.abs(when - first) < 1e-6);
}

// The chord backing on the sample: chords struck with their own root in the bass, following a
// correction, and the balance fading the song out.
test('the sample plays a chord backing that follows corrections', async ({ page }) => {
  await page.addInitScript(RECORD_STARTS);
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByRole('status', { name: 'Analysis results' })).toBeVisible({
    timeout: 30_000,
  });

  const practice = page.getByRole('group', { name: 'Practice' });
  const toggle = practice.getByRole('button', { name: 'Chords', exact: true });
  const balance = practice.getByRole('slider', { name: 'Song and chords balance' });
  const play = practice.getByRole('button', { name: 'Play' });
  const pause = practice.getByRole('button', { name: 'Pause' });
  const starts = () => page.evaluate('window.__starts') as Promise<Start[]>;
  const clear = () => page.evaluate('window.__starts.length = 0');
  const chord = page.locator('.chord').nth(4);

  await expect(balance).toBeDisabled();
  await expect(practice).toHaveAttribute('data-song-gain', '1');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(practice).toHaveAttribute('data-chord-gain', '1');

  /** Seek to the chord, play a moment, and return the first strike's voices. */
  async function strikeAtChord(): Promise<Start[]> {
    await chord.click();
    await clear();
    await play.click();
    await page.waitForTimeout(400);
    await pause.click();
    return firstStrike(await starts());
  }

  // A strike is a block of four or five voices, the chord's root in the bass, scheduled ahead.
  const name = (await chord.locator('.chord-name').textContent()) ?? '';
  const strike = await strikeAtChord();
  expect(strike.length).toBeGreaterThanOrEqual(4);
  expect(strike.length).toBeLessThanOrEqual(5);
  for (const [when, now] of strike) expect(when).toBeGreaterThanOrEqual(now - SCHEDULE_SLACK);
  const bass = Math.min(...strike.map(([, , hz]) => hz));
  expect(pitchClassOf(bass)).toBe(rootOf(name));

  // Correct the chord to one a tritone away: the backing plays the new root.
  const corrected = (rootOf(name) + 6) % 12;
  const editor = page.getByRole('form', { name: /^Edit chord at / });
  await expect(editor).toBeVisible();
  const option = await editor
    .getByLabel('Root')
    .locator('option')
    .evaluateAll(
      (options: { textContent: string | null }[], pc: number) =>
        options
          .map((o) => o.textContent ?? '')
          .find((text) => {
            const letters: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
            const [, letter = 'C', accidental = ''] = /^([A-G])([b#]?)/.exec(text) ?? [];
            const shift = accidental === 'b' ? -1 : accidental === '#' ? 1 : 0;
            return ((letters[letter] ?? 0) + shift + 12) % 12 === pc;
          }),
      corrected,
    );
  expect(option).toBeTruthy();
  await editor.getByLabel('Root').selectOption({ label: option ?? '' });
  await editor.getByRole('button', { name: 'Apply' }).click();
  const after = await strikeAtChord();
  expect(pitchClassOf(Math.min(...after.map(([, , hz]) => hz)))).toBe(corrected);

  // The balance at 100: the chords alone.
  await balance.fill('100');
  await expect(practice).toHaveAttribute('data-song-gain', '0');
  await expect(practice).toHaveAttribute('data-chord-gain', '1');
  await toggle.click();
  await expect(practice).toHaveAttribute('data-song-gain', '1');
});

// The circle of fifths: the chord sounding is marked, a played chord seeks to its next time, and
// a correction to a chord not played yet turns its place into a button.
test('the circle of fifths follows the sample and seeks', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const circle = page.getByRole('region', { name: 'Circle of fifths' });
  await expect(circle).toBeVisible({ timeout: 30_000 });
  await expect(circle.getByText(/^In Bb major: its six main chords are shaded\./)).toBeVisible();

  const current = circle.locator('button[aria-current]');
  await expect(current).toHaveText('Bb');
  await expect(current).toHaveAccessibleName(/^Bb major, (twice|\d+ times), next at /);

  // F (the dominant) is played: clicking it seeks to an F on the timeline.
  const f = circle.getByRole('button', { name: /^F major, / });
  await f.click();
  await expect(f).toHaveAttribute('aria-current', 'true');
  const sounding = page.locator('.chord[aria-current]');
  await expect(sounding.locator('.chord-name')).toHaveText('F');
  const seconds = await page
    .locator('audio')
    .evaluate((a: { currentTime: number }) => a.currentTime);
  const clock = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`;
  await expect(sounding).toHaveAttribute('title', new RegExp(`^F .* at ${clock}`));

  // C major is not played: a plain label until the first chord is corrected to C.
  await expect(circle.getByRole('button', { name: /^C major/ })).toHaveCount(0);
  await expect(circle.getByText('C major, not played')).toBeAttached();
  const timeline = page.getByRole('region', { name: 'Chord timeline' });
  await timeline.getByRole('list', { name: 'Chords' }).getByRole('button').first().click();
  const editor = timeline.getByRole('form', { name: /^Edit chord at / });
  await editor.getByLabel('Root').selectOption({ label: 'C' });
  await editor.getByRole('button', { name: 'Apply' }).click();
  await expect(circle.getByRole('button', { name: /^C major, once, next at / })).toBeVisible();
});

// A teaching card on the sample: its example shows, "Hear it" pauses the song and plays the
// example until pressed again, and "Hear it in the song" plays from the explanation's place.
test('a teaching card on the sample plays its example and its place', async ({ page }) => {
  await page.addInitScript(RECORD_STARTS);
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByRole('status', { name: 'Analysis results' })).toBeVisible({
    timeout: 30_000,
  });

  const item = page.locator('.explanation[data-kind="cadence"]').first();
  const card = item.locator('details.card');
  await expect(card.getByRole('button', { name: 'Hear it', exact: true })).toBeHidden();
  await item.getByText('Why this works').click();
  await expect(card.locator('h4')).toBeVisible();
  const example = card.getByLabel('Example');
  await expect(example.locator('.card-chord').first()).toHaveText(/^[A-G][#b]?/);
  await expect(example.locator('.card-numeral').first()).toHaveText(/^[ivIV]/);

  // "Hear it" pauses the playing song and starts oscillators; a second press stops it.
  const practice = page.getByRole('group', { name: 'Practice' });
  await practice.getByRole('button', { name: 'Play' }).click();
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  const hear = card.getByRole('button', { name: 'Hear it', exact: true });
  await page.evaluate('window.__starts.length = 0');
  await hear.click();
  await expect(hear).toHaveAttribute('aria-pressed', 'true');
  await expect(practice.getByRole('button', { name: 'Play' })).toBeVisible();
  const starts = (await page.evaluate('window.__starts')) as Start[];
  expect(starts.length).toBeGreaterThanOrEqual(8);
  await hear.click();
  await expect(hear).toHaveAttribute('aria-pressed', 'false');

  // "Hear it in the song" moves the playhead to the explanation's first place and plays.
  const at = /at (\d+):(\d\d)/.exec((await item.locator('.explanation-time').textContent()) ?? '');
  const start = Number(at?.[1]) * 60 + Number(at?.[2]);
  await card.getByRole('button', { name: 'Hear it in the song' }).click();
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  const now = await page.locator('audio').evaluate((a: { currentTime: number }) => a.currentTime);
  expect(now).toBeGreaterThanOrEqual(start - 0.05);
  expect(now).toBeLessThan(start + 2);
});

// Presses the meter editor's Tap button six times, 600 ms apart (a string: no DOM types here).
const TAP_SIX = `new Promise((done) => {
  const tap = [...document.querySelectorAll('form[aria-label="Edit meter"] button')].find(
    (button) => button.textContent === 'Tap',
  );
  let left = 6;
  const press = () => {
    tap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    if (--left > 0) setTimeout(press, 600);
    else done();
  };
  press();
})`;

/** Longer than the meter editor's pause that starts a new run of taps. */
const TAP_RESET_MS = 2_500;

// Tap tempo: four taps or more at a known interval while the song plays set the tempo; undo
// puts the detected one back.
test('tapping the beat sets the tempo on the sample', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const header = page.getByRole('status', { name: 'Analysis results' });
  const tempo = header.getByRole('definition').nth(1);
  await expect(tempo).toHaveText(/^11[67] BPM/, { timeout: 30_000 });
  await tempo.getByRole('button', { name: /beats per bar/ }).click();
  const editor = page.getByRole('form', { name: 'Edit meter' });
  const tap = editor.getByRole('button', { name: 'Tap' });

  // Paused, a tap asks for the song; playing, it counts up to four.
  await tap.click();
  await expect(editor).toContainText('Play the song, then tap along');

  const practice = page.getByRole('group', { name: 'Practice' });
  await practice.getByRole('button', { name: 'Play' }).click();
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  await tap.click();
  await expect(editor).toContainText('Keep tapping: 1 of 4');
  await page.waitForTimeout(TAP_RESET_MS);
  // 100 BPM: six taps 600 ms apart, timed in the page, since a click from the test takes a
  // varying time of its own.
  await page.evaluate(TAP_SIX);
  await practice.getByRole('button', { name: 'Pause' }).click();
  await expect(tempo).toHaveText(/^(98|99|100|101|102) BPM/);
  await expect(tempo).toContainText('bars set by you');
  await expect(editor).toContainText(/Tapped (98|99|100|101|102) BPM from 6 taps/);

  // The run of taps is one undo step.
  await page
    .getByRole('region', { name: 'Chord timeline' })
    .getByRole('button', { name: 'Undo last change' })
    .click();
  await expect(tempo).toHaveText(/^11[67] BPM/);
  await expect(tempo).not.toContainText('set by you');
});
