import { expect, test, type Page } from '@playwright/test';

// Records each oscillator start, the audio context, and both clocks on every frame once it exists.
const RECORD = `
  window.__starts = [];
  window.__clocks = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when = 0) {
    window.__starts.push([when, this.context.currentTime, this.frequency.value]);
    return start.call(this, when);
  };
  window.__plays = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (window.__context) window.__plays.push(window.__context.currentTime);
    return play.call(this);
  };
  const Native = window.AudioContext;
  window.AudioContext = class extends Native {
    constructor(...args) {
      super(...args);
      window.__context = this;
    }
  };
  const read = () => {
    const audio = document.querySelector('audio');
    if (window.__context && audio) {
      window.__clocks.push([window.__context.currentTime, audio.currentTime, audio.playbackRate]);
    }
    requestAnimationFrame(read);
  };
  requestAnimationFrame(read);
`;

type Start = [when: number, now: number, frequency: number];
type Clock = [context: number, media: number, rate: number];

/** Loads the sample; returns the practice group, its BPM and beats per bar. */
async function loadSample(page: Page) {
  await page.addInitScript(RECORD);
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const results = page.getByRole('status', { name: 'Analysis results' });
  await expect(results).toBeVisible({ timeout: 30_000 });
  const text = (await results.textContent()) ?? '';
  const bpm = Number(/(\d+) BPM/.exec(text)?.[1]);
  const beatsPerBar = Number(/(\d+) beats? per bar/.exec(text)?.[1]);
  const practice = page.getByRole('group', { name: 'Practice' });
  return { practice, bpm, beatsPerBar };
}

test('count-in clicks one bar before the song moves', async ({ page }) => {
  const { practice, bpm, beatsPerBar } = await loadSample(page);
  expect(beatsPerBar).toBeGreaterThan(1);

  const countIn = practice.getByRole('button', { name: 'Count-in' });
  await countIn.click();
  await expect(countIn).toHaveAttribute('aria-pressed', 'true');
  // The click stays off: the count-in is the only sound before the song.
  await practice.getByRole('button', { name: 'Play' }).click();
  await expect(practice.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect
    .poll(() =>
      page.locator('audio').evaluate((audio: { currentTime: number }) => audio.currentTime),
    )
    .toBeGreaterThan(0.5);
  await practice.getByRole('button', { name: 'Pause' }).click();

  const starts = ((await page.evaluate('window.__starts')) as Start[]).filter(
    ([, , f]) => f === 1000 || f === 1500,
  );
  const clocks = (await page.evaluate('window.__clocks')) as Clock[];
  // One bar of clicks, the first accented, a beat apart, and none once the song plays.
  expect(starts.map(([, , f]) => f)).toEqual([1500, ...Array<number>(beatsPerBar - 1).fill(1000)]);
  const gaps = starts.slice(1).map(([when], i) => when - (starts[i]?.[0] ?? 0));
  for (const gap of gaps) expect(gap).toBeCloseTo(60 / bpm, 1);
  // The song had not moved by the last click.
  const last = starts.at(-1)?.[0] ?? 0;
  const before = clocks.filter(([context]) => context <= last);
  expect(before.length).toBeGreaterThan(0);
  for (const [, media] of before) expect(media).toBe(0);
  // Where media time 0 sounded, by the clocks: about a beat (or less, up to the first beat) after
  // the last click.
  const moving = clocks.filter(([, media]) => media > 0).slice(0, 20);
  const origins = moving
    .map(([context, media, rate]) => context - media / rate)
    .toSorted((a, b) => a - b);
  const origin = origins[origins.length >> 1] ?? 0;
  // play() was called early by the start latency, which measured a few ms here (ADR 0030).
  const plays = (await page.evaluate('window.__plays')) as number[];
  expect(plays).toHaveLength(1);
  expect(Math.abs(origin - (plays[0] ?? 0))).toBeLessThan(0.03);
  expect(origin).toBeGreaterThan(last);
  expect(origin - last).toBeLessThan(60 / bpm + 0.1);
});

test('pressing Pause during the count-in cancels it', async ({ page }) => {
  const { practice } = await loadSample(page);
  await practice.getByRole('button', { name: 'Count-in' }).click();
  await practice.getByRole('button', { name: 'Play' }).click();
  await practice.getByRole('button', { name: 'Pause' }).click();
  await expect(practice.getByRole('button', { name: 'Play' })).toBeVisible();
  await page.waitForTimeout(3_000);
  expect(await page.evaluate('window.__plays')).toEqual([]);
  expect(await page.locator('audio').evaluate((audio: { paused: boolean }) => audio.paused)).toBe(
    true,
  );
});
