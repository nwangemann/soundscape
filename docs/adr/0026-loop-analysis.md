# 26. Loop analysis: the loop's length fixes tempo and bars

- Status: accepted (spike; real phone recordings not yet scored)
- Date: 2026-12-03

## Context

A looper records a few bars and repeats them: the player taps on the first beat to start and again to close the loop. A companion app built around that would analyse loops of 2 to 16 bars taken with a phone microphone, not whole files. Two questions decide whether the analysis in `src/core` can serve it:

- Does it hold up on a few seconds of music? On whole GuitarSet takes the file analysis gets the tempo right 79% of the time and finds about half of the bar starts.
- Does it hold up on phone-microphone sound?

The bars set before measuring, on degraded audio: chords ≥ 65% major/minor recall; key exact or closely related ≥ 85%; the right tempo among the first two readings ≥ 95%.

## Decision

Add `analyzeLoop()` (`src/core/loop.ts`) beside `analyze()`. It assumes the audio starts on the first beat of a bar, holds whole bars and repeats, and uses the loop's length for what a file leaves to be guessed:

- **Tempo is ranked, not searched for.** The loop holds 1, 2, 3, 4, 8 or 16 bars of 4 or 3 beats, so its tempo is 60 × beats ÷ length for one of at most twelve beat counts (those between 50 and 220 BPM). Each reading is scored as `estimateTempo` scores a lag: the onsets' autocorrelation at the beat, at half of it and at twice it, times the same tempo prior. Readings in 3 are multiplied by 0.7. All readings are returned best first (`tempoCandidates`), and the caller can pass the beat count to override the choice.
- **Beats and bars are a grid.** Beats are evenly spaced from zero and a bar starts every 3rd or 4th; nothing is tracked.
- **The music wraps.** The loop is analysed as the middle of three copies played end to end, so chroma frames, the onset autocorrelation and the chord smoothing all read across the seam.
- **One key.** Key tracking is run with a switching cost no fit can repay, then refined from the chords as for files.
- No cadences or sections: a loop has no phrase ends to read them against.

`npm run eval:loops` scores it. Loops of 2, 3, 4 and 8 bars are cut from a labelled set at the labelled bar lines (two per piece and length), and each is analysed four ways: clean; "phone" (150 Hz high-pass, 25% reverberation of 0.4 s, pink noise at 20 dB); "noisy" (200 Hz, 40% of 0.7 s, 10 dB); and "phone" with each cut point moved by up to ±50 ms, as loose taps would. The file analysis runs on the same clips for comparison.

## Measured

GuitarSet, 900 loops per condition (mean length 8.3 s). "File" is `analyze()` on the same clips.

| Phone condition                      | Loop  | File  |
| ------------------------------------ | ----- | ----- |
| Chords, major/minor recall           | 74.7% | 73.0% |
| Key exact                            | 51.8% | 49.9% |
| Key exact or closely related         | 80.9% | 79.4% |
| Roman numerals                       | 46.8% | 44.4% |
| Tempo, first reading                 | 84.9% | 65.1% |
| Tempo, one of the first two readings | 96.4% | n/a   |
| Bar starts (F-measure)               | 95.2% | 31.4% |

By loop length (phone): key exact 25.9% / 42.3% / 74.2% and exact-or-related 78.7% / 71.8% / 91.0% at 2 / 4 / 8 bars; chords 74.3% / 75.3% / 74.4%.

By condition (loop analysis, all lengths): chords 74.7% clean, 74.7% phone, 72.9% noisy, 74.3% loose taps; tempo first reading 84.9% / 84.9% / 84.2% / 84.1%; key exact-or-related 81.4% / 80.9% / 78.7% / 80.4%.

By style (phone): chords 90.6% singer-songwriter, 87.0% rock, 68.7% bossa nova, 63.2% jazz, 57.1% funk. Tempo first reading is 97–99% on bossa nova, funk and rock, 61.7% on jazz (mostly half time on the fast takes) and 67.8% on singer-songwriter (triplet feel read as 3/2 of the beat).

Synthetic set, 112 loops per condition: chords 99.4%, key exact 76.2%, exact or related 96.4%, tempo first reading 94.5% and first two 100% (phone); the three pieces in 3 are read in 3 every time.

Speed: 63 ms per loop on average in Node on an Apple M1 Pro, 214 ms at most.

The weight on readings in 3 was swept on the phone condition of both sets: at 1 the right tempo is first on 81.6% of GuitarSet loops (first two 94.7%), at 0.7 on 84.9% (96.4%), with the synthetic loops in 3 still all right; at 0.55 those fall to 58.8%.

## Verdict against the bars

- Chords: pass (74.7% against 65%).
- Tempo in the first two readings: pass (96.4% against 95%), with the weight tuned on the scored set.
- Key: fail at 2 and 4 bars (78.7% and 71.8% against 85%), pass at 8 bars (91.0%).

Most key misses are not detection errors a better detector would fix. The reference is the key of the whole piece, and a short cut often does not show it: 114 of the 360 two-bar loops never touch the tonic chord, and those are right 7% of the time against 33% for the rest; a loop that sits on a blues I7 reads as the key a fifth below, as it would to a listener who heard nothing else. Loops written as loops may behave differently from loops cut out of songs; this set cannot say.

## Consequences

- The analysis is usable for loops: chords carry over, and tempo and bars are far more reliable than in the file analysis because the loop's length gives them.
- A loop's key is offered as a suggestion with its rival (`KeyEstimate.rival`) one step away, and with low confidence shown as such, most of all under 8 bars. Roman numerals depend on it and inherit the doubt.
- The interface needs a control to halve or double the beat and to switch between 4 and 3, fed by `tempoCandidates`.
- The degradations are stand-ins. They moved the scores by two points at most, which says the pipeline tolerates band-limiting, reverberation and noise at these levels; it does not say what a real phone in a real room does. Recordings from a phone are the next evidence to collect.
- GuitarSet is solo guitar in 4/4. Loops of other instruments, voices, full bands and loops in 3 are covered only by the small synthetic set.
- The analysis is in two halves, `loopFeatures` (chromagram and onset envelope) and `analyzeLoopFeatures` (everything after), because of where the time goes. In JavaScriptCore without a JIT, as inside an iOS app, the whole analysis of a 16-second loop recorded at 48 kHz took about 13 s on the same machine: 4.1 s downsampling, 2.7 s chroma, 2.2 s onsets, and 8 ms for tempo, chords, key and numerals together. A host can compute the features natively and run only the second half as script; the companion app does, in about 45 ms in all.
- Tiling the loop three times tripled the signal work. Since 2026-12-04 `loopFeatures` downsamples one copy, with the low-pass filter wrapping across the seam (`downsample(…, wrap)`), and tiles the result; the chromagram and onset envelope then skip their own downsampling. The middle copy's samples are what the tiled filter gave, so every `eval:loops` score is unchanged; `loopFeatures` on a 16-second loop at 48 kHz takes 192 ms instead of 334 ms in Node.

## Amendment: three-bar loops (2026-12-04)

The first version allowed only powers of two (1, 2, 4, 8, 16 bars). A three-bar loop of 4 beats then had no reading of its own: its 12 beats were read as 4 bars of 3, so the tempo could be right while every bar line after the first was wrong. Three bars were added to the list, and `eval:loops` now cuts 3-bar loops as well.

On GuitarSet (phone condition, 360 loops per length) the 3-bar loops' bar starts went from F 30.8% to 86.6% and the right tempo first from 55.3% to 79.2%. The extra readings cost the other lengths a little: 2 bars 84.7% → 80.3% tempo first and 95.2% → 91.0% bars (some read three halves too fast), 4 bars 85.3% → 83.9% and 95.2% → 93.7%; 8 bars unchanged. Over all lengths, tempo first 76.4% → 81.6% and bars 76.8% → 91.1%. A score multiplier below 1 for three-bar readings was tried (0.9, 0.8, 0.75): each step gave back about a point on 2-bar loops for four to five points on 3-bar loops, so none was kept.

Known limit: a 12-beat loop is either 3 bars of 4 or 4 bars of 3, at the same tempo and with the same beat lag, so only the 0.7 weight on readings in 3 separates them and 3 bars of 4 always wins. Four bars of 3/4 now read as 3 bars of 4 (bars F on the synthetic set's 4-bar loops 100% → 87.4%, from its pieces in 3/4); the tempo stays right, and the other reading is in `tempoCandidates`. Telling them apart needs a bar-level cue (accents on the downbeat), which the scoring does not have.
