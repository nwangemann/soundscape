# 30. Practice timing: a worklet clock, a count-in and tap tempo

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

## Count-in

A "Count-in" toggle after the click's volume in the practice bar (off by default, disabled without beats, not stored) makes Play click one bar before the song starts.

- **One bar, on Play only.** The practice bar's Play and Space on the timeline go through `PracticeAudio.toggle`; with Count-in on and the player paused, it clicks `beatsPerBar` times (the meter as corrected, 4 when unknown, and the same count when the bars are a guess) and then plays. A loop's wrap and a seek while playing never count in: either would stop the music every pass. Pressing Play (now reading Pause) again during the count-in cancels it, and so does any event of the media element (a seek, or playing from the browser's own controls).
- **It works with Click off.** The count-in is then the only sound before the song. Its clicks go through the click's gain, so the click volume sets them too. The first count-in builds the audio graph, as switching on the click does, inside the listener's press.
- **The tempo is local and slowed.** `countIn` in `schedule.ts` takes the median gap of the beats around the playhead over one bar (`beatPeriod`) and divides it by the playback rate, so at 50% the count-in is half as fast. The first click is accented and starts 100 ms after the press, so it is never late.
- **The song's next beat follows the bar.** When the next beat is less than a beat after the playhead, the song starts early by that much (in context time), so the beat lands where a fifth click of a 4-beat bar would. From a silent intro (the next beat further away), the song starts when the bar ends. Below normal speed the clicks move earlier by `stretchLag`, as the click does.
- **`play()` is timed by a timer.** It is called `START_LATENCY_SECONDS` before the planned start. The count-in follows a press, so the page is showing and its timers run on time. Measured in Chromium (headless, five runs), media time began moving −2 to +4 ms from the `play()` call by the clocks the scheduler reads, so the constant is 0. Output latency is shared by song and click (ADR 0025), so it does not change the gap.

The browser tests check, with Click off, that Play gives one bar of clicks a beat apart (the first accented), that the song's clock does not move until after the last of them and starts within a beat of it, within 30 ms of `play()`; and that Pause during the count-in cancels it.

## Tap tempo

When the tracker finds the wrong tempo or puts the beats on the "and", the listener can tap the beat. "Tap" sits in the meter editor beside Half-time and Double-time, and it corrects the beat the same way they do: as an edit in the undoable list.

- **Taps are media times.** Each tap reads the element's `currentTime` (`Player.now()`), so a tap at 50% speed lands where it does in the recording, and taps at any speed give the recording's own tempo. Taps count only while the song plays. Tapping slowed down is easier, and it is the reason taps are not wall-clock times.
- **The grid.** `tapGrid` in `src/core/correction.ts` takes the median gap between taps as the period. A gap more than 40% off it marks a stray tap; a tap is kept when a gap on either side fits. The phase is the circular mean of the kept taps against the period, so early and late taps average out and no tap counts as the "first". Fewer than four kept taps change nothing.
- **The beats.** `retimeBeats` replaces the tracker's beats with a uniform grid at that period and phase over the recording (from its start to the last beat, chord or tap) and sets the tempo from the period. Beats per bar is kept, the first bar on the new beat nearest the old first bar, as `rescaleBeats` does. A uniform grid ignores tempo drift: accepted for practice. When nobody taps, the tracker's beats stay.
- **One run, one undo step.** From the fourth tap that agrees, every tap updates the beats, so the click and the bar lines follow while the listener taps. A run of taps is one edit: an edit with the same first tap replaces the last one. A pause over 2 s of media time, or a tap before the last (a seek), starts a new run.
- **No tap key.** Space stays Play/Pause on the timeline, and there is no global tap key, so typing elsewhere never taps. Tap takes a pointer press (on pointer down, the moment of the tap, not the release) or Enter and Space on the focused button.
- **No detection change.** Tap tempo is a listener correction like the others, so the evaluations are not re-run.

The unit tests cover steady taps, a stray tap, jittered taps, too few taps, taps at half speed in media time, and a run of taps as one undo step. A browser test presses the sample's Tap button every 600 ms (timed in the page) while it plays: the header reads 98 to 102 BPM with "bars set by you", and one undo puts the detected 116–117 BPM back. A first tap, then a pause, starts a new run.

## Consequences

- The click and the backing keep time in a hidden tab in Chromium, muted. With sound playing, Chromium throttles less, and Safari and Firefox have their own rules; those cases have not been measured.
- Whether the count-in leads into the song cleanly by ear, and the start latency in Safari and Firefox, are not measured.
- Tapped beats are as good as the listener's taps, and a uniform grid drifts away from a song that speeds up or slows down. Reset to detected puts the tracker's beats back.
- The worklet does a few operations per render quantum: its cost was not measured on its own.
- The media element still decides what is heard when; the worklet's 25 ms is audio time, so the scheduler's cadence no longer depends on the page's timers at all.
