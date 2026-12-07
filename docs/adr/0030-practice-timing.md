# 30. Practice timing: a worklet clock for the click

- Status: accepted
- Date: 2026-12-07

## Context

The click and the chord backing are scheduled live ([ADR 0025](0025-practice-audio-sync.md)): a lookahead scheduler wakes every 25 ms, reads the media element's clock and queues the sounds due in the next 200 ms. It was woken by `setInterval`. Browsers slow the timers of a hidden page, so ADR 0025 listed "the click may drop out in a hidden tab" as a limit, unmeasured.

It was measured in December 2026, in Chromium (Playwright's build, driven over the DevTools protocol with its window minimized, since Playwright itself keeps pages marked visible), with the sample at 117 BPM looping and sound muted. Muted, the page does not count as playing sound, which is the case where browsers throttle hardest.

| Hidden for | Scheduler wakes | Clicks queued late¹      | Beats |
| ---------- | --------------- | ------------------------ | ----- |
| 30 s       | once a second   | 45 of 55, in pairs       | 56    |
| 6 min      | once a minute²  | 271 of 317; 383 got none | 700   |
| (shown)    | every 25 ms     | none                     | —     |

¹ Queued after their time, so they sound when the scheduler next wakes, not on the beat.
² After five minutes hidden, Chromium wakes chained timers once a minute.

## Decision

**An AudioWorklet wakes the scheduler.** `src/ui/practice/ticker.ts` loads a processor of a dozen lines from a Blob URL, so it needs no separate asset. It makes no sound: it counts render quanta on the audio thread, which is not throttled, and posts a message every 25 ms of audio time (`tickFrames`: 1200 frames at 48 kHz). Each message runs the existing tick on the main thread. The node is connected to the output (adding silence) while the scheduler runs, and disconnected, its messages ignored, while it is stopped.

- **Scheduling stays on the main thread.** It reads the media element's `currentTime`, which a worklet cannot see. Only the wake-up moved; the arithmetic in `schedule.ts` is unchanged.
- **The timer stays as the fallback.** The worklet loads asynchronously; until it is ready, and wherever `AudioWorklet` is missing or the module fails, `setInterval` wakes the scheduler as before.
- **A longer queue while hidden.** With `document.hidden`, the scheduler queues 1.5 s ahead instead of 0.2 s, so a page on the timer fallback, woken once a second, still has the next beats queued. The cost: a seek while hidden can leave up to 1.5 s of queued sound, which the seek event clears, as it clears the 0.2 s queue now.

## Measured

The same measurement with the worklet:

| Hidden for | Clicks queued late | Gaps over 1.5 beats |
| ---------- | ------------------ | ------------------- |
| 30 s       | 2 of 65³           | 0                   |
| 6 min      | 1 of 767³          | 0                   |

³ The recorder counts every click queued, including those cancelled and queued again when the loop restarts (a seek), so the counts exceed the beats. The late clicks are at the loop's restart, where a beat up to 30 ms behind the playhead sounds at once by design.

The browser tests check that the worklet is created and the clicks fall a beat apart, ahead of their time, both with it and with `AudioWorkletNode` removed.

## Consequences

- The click and the backing keep time in a hidden tab in Chromium, muted. With sound playing, Chromium throttles less, and Safari and Firefox have their own rules; those cases have not been measured.
- The worklet does a few operations per render quantum: its cost was not measured on its own.
- The media element still decides what is heard when; the worklet's 25 ms is audio time, so the scheduler's cadence no longer depends on the page's timers at all.
