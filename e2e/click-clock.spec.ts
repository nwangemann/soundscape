import { expect, test, type Page } from '@playwright/test';

// Records each oscillator start and each tick worklet the page creates.
const RECORD = `
  window.__starts = [];
  window.__worklets = 0;
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when = 0) {
    window.__starts.push([when, this.context.currentTime, this.frequency.value]);
    return start.call(this, when);
  };
  if (window.AudioWorkletNode) {
    const Native = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends Native {
      constructor(...args) {
        super(...args);
        window.__worklets++;
      }
    };
  }
`;

// A browser without AudioWorklet: the scheduler falls back to its timer.
const NO_WORKLET = `delete window.AudioWorkletNode;`;

type Start = [when: number, now: number, frequency: number];

/** Plays the sample with the click on for three seconds; returns the BPM and the click starts. */
async function playClicks(page: Page): Promise<{ bpm: number; starts: Start[] }> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const results = page.getByRole('status', { name: 'Analysis results' });
  await expect(results).toBeVisible({ timeout: 30_000 });
  const bpm = Number(/(\d+) BPM/.exec((await results.textContent()) ?? '')?.[1]);
  const practice = page.getByRole('group', { name: 'Practice' });
  await practice.getByRole('button', { name: 'Click', exact: true }).click();
  await practice.getByRole('button', { name: 'Play' }).click();
  await page.waitForTimeout(3_000);
  await practice.getByRole('button', { name: 'Pause' }).click();
  const starts = (await page.evaluate('window.__starts')) as Start[];
  return { bpm, starts: starts.filter(([, , f]) => f === 1000 || f === 1500) };
}

/** One click per beat, each queued ahead of its time, a beat apart. */
function expectOnTheBeat(bpm: number, starts: readonly Start[]) {
  const expected = (3.2 * bpm) / 60;
  expect(starts.length).toBeGreaterThanOrEqual(Math.floor(expected) - 1);
  expect(starts.length).toBeLessThanOrEqual(Math.ceil(expected) + 1);
  for (const [when, now] of starts) expect(when).toBeGreaterThanOrEqual(now - 0.012);
  const gaps = starts.slice(1).map(([when], i) => when - (starts[i]?.[0] ?? 0));
  for (const gap of gaps) expect(gap).toBeCloseTo(60 / bpm, 1);
}

test('an audio worklet drives the click scheduler', async ({ page }) => {
  await page.addInitScript(RECORD);
  const { bpm, starts } = await playClicks(page);
  expect(await page.evaluate('window.__worklets')).toBe(1);
  expectOnTheBeat(bpm, starts);
});

test('without AudioWorklet the click still keeps time on a timer', async ({ page }) => {
  await page.addInitScript(NO_WORKLET + RECORD);
  const { bpm, starts } = await playClicks(page);
  expect(await page.evaluate('window.__worklets')).toBe(0);
  expectOnTheBeat(bpm, starts);
});
