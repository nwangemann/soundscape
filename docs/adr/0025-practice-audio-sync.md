# 25. Practice audio sync

- Status: accepted
- Date: 2026-12-02

## Context

The practice tools (loops, slow-down, a click track and, next, a chord backing) all play with the recording. They need one clock, so the click and the backing stay on the song's beats through seeks, loops and speed changes. The app already plays the file with an `<audio>` element, whose `preservesPitch` gives slowing down without a time-stretch dependency, and whose native controls people know.

## Decision

### The audio element stays the player and the clock

Loops, speed, the click and the backing all hang off the existing `<audio>` element. Web Audio is added lazily, the first time the click (or later the backing) is switched on: that click is a user gesture, so the context may start. The element is then routed through the context, `createMediaElementSource(audio)` → song gain → master → destination, and the click's gain feeds the same master, so song and click leave through one output with one latency. Until then playback is untouched. An element can be routed only once, so the graph is built once per file and closed when the results go.

Accepted costs: a loop's seam is a media seek (tens of milliseconds, not sample-accurate), and the click's timing depends on how well `audio.currentTime` tracks what is heard (measured below).

### Clicks are scheduled live

One lookahead scheduler (`src/ui/practice/engine.ts`, arithmetic in `schedule.ts`) runs every 25 ms while playing. Each tick it reads the element's `currentTime` and the context's `currentTime`, keeps one reading of both clocks (`ClockSync`: media time, context time, rate), moves that reading a tenth of the way towards the new one (smoothing the reading noise), and starts one oscillator for each beat due in the next 200 ms of context time, at `context + (beat − media) / rate`. A disagreement of more than 50 ms is a jump the events missed and starts a fresh reading.

A seek (and so a loop wrap, which is a seek), `playing`, a pause, a rate change, a new loop or new beats (a bar correction) silence what is pending and take a fresh reading. Nothing is scheduled at or past a loop's end, so nothing is scheduled across a wrap. At a fresh reading, a beat up to 30 ms behind the playhead still sounds at once, so a loop's first beat is not dropped. `playing` is used rather than `play`: the clock only moves from `playing`, and syncing on both clicked the first beat twice.

Each click is an `OscillatorNode` through a gain envelope: 1000 Hz, 1500 Hz on a downbeat, an exponential decay over 30 ms.

### Calibration

A constant `CLICK_OFFSET_SECONDS` is added to every click, and below normal speed a measured `stretchLag(rate)` = 70 ms × (1 / rate − 1) is taken off: while the browser's pitch-keeping stretch runs, the element's `currentTime` lags what it has already played, so the song sounds earlier than its clock says. At normal speed the stretch is bypassed. Faster rates (from the browser's own menu) were not measured and get no lag.

## Measurement

A scratch Playwright script (headless Chromium, the built app) analysed a 240 s WAV of 10 ms, 200 Hz bursts every 0.5 s (120 BPM) and played it with the click on. An init script tapped the output: the song through a 400 Hz low-pass into a `ScriptProcessorNode` that logs where it crosses a threshold (in context time), and each click oscillator into an identical recorder of its own. Both pass through the same kind of recorder, which adds about 43 ms of its own, so the difference cancels it. (A first version used a 900 Hz high-pass on the mixed output for the clicks; below 100% it also caught the splice transients of the stretched song, so the clicks are tapped directly.) Each click is paired with the nearest burst.

The app's own beats on that file are 13.1 ms early (median; 5th–95th percentile −18 to −8 ms, a saw-tooth from the analysis frame grid). That is detection, and it is heard as such; the sync error is click − burst less that bias (scaled by the rate, since it is in media time).

Before the stretch lag, the sync error was −2 ms at 100% and +12, +25, +54 and +70 ms late at 90%, 75%, 60% and 50% (15–60 s runs), with no drift. That fits 70 ms × (1 / rate − 1). After it:

| Speed | Played | Click − burst, median (5th–95th) | Sync error, median | Sync error, 95th percentile of size | Drift, first to last 30 s |
| ----- | ------ | -------------------------------- | ------------------ | ----------------------------------- | ------------------------- |
| 100%  | 230 s  | −15.0 ms (−20.4 to −9.9)         | −1.9 ms            | 7.3 ms                              | −0.2 ms                   |
| 90%   | 40 s   | −8.6 ms (−22.7 to 8.3)           | 5.9 ms             | 22.8 ms                             | 0.2 ms                    |
| 75%   | 40 s   | −16.0 ms (−30.0 to 0.0)          | 1.5 ms             | 18.4 ms                             | 0.4 ms                    |
| 60%   | 40 s   | −15.0 ms (−23.5 to −7.1)         | 6.8 ms             | 14.7 ms                             | −0.6 ms                   |
| 50%   | 230 s  | −27.1 ms (−37.6 to −16.5)        | −0.9 ms            | 11.5 ms                             | −1.2 ms                   |

The acceptance bar was a sync median within 10 ms, a 95th percentile within 30 ms and drift within 10 ms over 4 minutes at 100% and 50%; every speed meets it. The sync median at 100% is under 5 ms, so `CLICK_OFFSET_SECONDS` stays 0.

## Chord backing

The backing plays the chords as corrected, struck on the beats exactly as the MIDI export writes them: `chordStrikes` in `src/core/midi.ts` is shared by both, so the export and the backing cannot disagree. It is a second stream on the same scheduler, through its own gain into the master: each note is one oscillator with a `PeriodicWave` of ten harmonics at 1/k^1.5, shaped like the project's synth, an 8 ms attack, an exponential decay (time constant 1.4 s) and an 80 ms release (`src/ui/practice/voice.ts`). A note's length is its stretch of the song divided by the rate, so a strike lasts to the next beat at any speed; its pitch is the note's own, since nothing is resampled. A chord correction changes the notes and re-syncs, so the next strike already plays the new chord. Strikes take the same `stretchLag` as the click.

A "Song ↔ Chords" balance `b` from 0 to 100 sets the song gain to `min(1, 2(1 − b/100))` and the chord gain to `min(1, 2b/100)`: both full at 50, the chords alone at 100, the song alone at 0. With the backing off the song is at full gain whatever the balance.

Rejected: rendering the backing to a buffer in a worker (re-rendered at every speed change and correction, and drifting against the element); a sampled instrument (an asset to license and load for a practice aid); scheduling a whole chord as one node (a correction or a loop wrap must cut single notes).

## Rejected

- Playing a decoded `AudioBuffer` instead of the element: loops would be sample-accurate, but changing its rate changes its pitch, so slowing down would need a time-stretcher of our own.
- A second media element for the click: two clocks, and no way to bind them.
- Rendering the click (or the backing) to a buffer: it would have to be rendered again at every speed change and correction, and would drift against the element.
- One constant offset for all speeds: the stretch's latency grows as playback slows (about 70 ms at 50%, none at 100%), so a constant could match only one speed.

## Limits

- Measured in Chromium only, headless (its audio output is simulated, so the hardware output latency, which song and click share, is not in the numbers). Safari and Firefox stretch audio differently; their lag is unknown.
- Timers slow down in a hidden tab, so the click may drop out there; the song plays on. (Fixed since: an AudioWorklet drives the scheduler, [ADR 0030](0030-practice-timing.md).)
- A loop's seam is a media seek of tens of milliseconds.
- The click is only as right as the detected beats: on the test file they are 13 ms early, and that error is heard at the beat's place.
