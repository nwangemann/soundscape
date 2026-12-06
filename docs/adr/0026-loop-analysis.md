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

## Amendment: keys of the chords heard (2026-12-06)

The first reading put most short-loop key misses down to cuts that never reach the tonic. A closer breakdown of the GuitarSet loops (phone condition) does not bear that out: half the 2-bar loops never hold the tonic chord, yet they are exact or closely related as often as the rest (78.9% against 77.2%). The commonest miss is a key a third away. The pitch profile reads a loop in C major as E minor (major read as the minor key a major third up is the top miss in every style at 4 bars, about 45 of 104), and the chord step only weighs the tracked key's relative, fifths and parallel, so it never sees C major, even in a loop that is a C chord and nothing else. The right key was among those candidates for only 78% of 2-bar and 69% of 4-bar loops.

`refineKeysWithChords` gains an option, `chordKeys`, that adds the key of each major or minor chord heard (a major or major seventh chord as a major key, a minor or minor seventh chord as a minor key) to the candidates. Loops turn it on and weigh the profile 1 instead of 0.5, which an offline sweep found best for 2- and 4-bar loops. `eval:loops`, before → after:

| Phone condition                 | 2 bars      | 3 bars      | 4 bars      | 8 bars      |
| ------------------------------- | ----------- | ----------- | ----------- | ----------- |
| GuitarSet, exact or related     | 78.7 → 80.9 | 83.2 → 85.3 | 71.8 → 77.2 | 91.0 → 90.6 |
| GuitarSet, exact                | 25.9 → 28.8 | 42.7 → 45.0 | 42.3 → 50.4 | 74.2 → 76.6 |
| Synthetic set, exact or related | 79.1 → 79.2 | 97.2 → 99.4 | 98.9 → 98.9 | 100 → 100   |
| Synthetic set, exact            | 41.8 → 51.1 | 67.7 → 66.8 | 84.0 → 84.0 | 87.2 → 87.2 |

Roman numerals follow the key (GuitarSet over all lengths 45.1% → 49.0%). Chords, tempo and bars are unchanged.

The file analysis keeps `chordKeys` off. Turned on there, it lifts GuitarSet (key exact 77.5% → 81.9%, close 90.8% → 92.2%, numerals 64.0% → 67.1%), but the D dorian vamp in the synthetic set falls from 100% to 0% (key exact 99.6% → 95.9%) because the vamp's other chord becomes a candidate tonic. Turning it on for files needs a rule that keeps modal vamps. (Since done: [ADR 0008](0008-chord-aware-key.md), amendment of 2026-12-06, leaves the chord keys out when the tracked tonic triad takes 40% of the chord time, and turns them on for files and loops alike. On loops, phone condition, GuitarSet key close at 2 bars goes 80.9% → 81.7% and exact at 3 bars 45.0% → 45.3%, other lengths unchanged; synthetic 2-bar loops lose one loop, exact 51.1% → 48.6%, close 79.2% → 76.7%, other lengths unchanged.)

Short loops still miss the 85% bar on GuitarSet at 2 and 4 bars. What is left is mostly the reference: the key of the whole song, which a two-bar cut from the middle of a 12-bar form does not show. 4-bar cuts start on the tonic chord only 42% of the time. A bonus for a first chord that is the tonic helped loops written as loops (synthetic 2 bars, exact 43.5% → 67.4% in the sweep) but hurt GuitarSet's 4-bar cuts, so it was not kept. Neither scored set has a loop on a dominant-seventh tonic, as blues has, so that case is untested.

## Amendment: loops as written, and loops without their tonic (2026-12-06)

The GuitarSet loops are cut at evenly spread bar lines from songs, and their reference is the song's key, which a cut may not show. To judge key fixes on loops that can be right, `eval:loops` now adds two reports. No detection changed.

**Loops as written.** On the synthetic set, each pop and modal piece is also cut as a player would loop it: one and two cycles of its opening pattern, starting on its first chord, from the first and second cycle (`writtenLoops`; 13 pieces, 52 loops per condition). These report in their own table, so the cut-loop figures stay comparable.

| Loops as written, phone | Key exact | Exact or related | Tempo first reading |
| ----------------------- | --------- | ---------------- | ------------------- |
| One cycle               | 90.7%     | 100%             | 75.0%               |
| Two cycles              | 95.4%     | 100%             | 75.0%               |

Every pop loop is exact, including those that start on vi (F major from vi IV I V) and the borrowed iv. The only misses are E phrygian (i–II–i–vii, Em F Em Dm), read as A minor, a fifth below, in 3 of its 4 loops. Modes are scored as major or minor, so D dorian as D minor and G mixolydian as G major count as exact.

**Tonic chord in the loop.** Each loop is marked by whether the reference key's tonic triad (sevenths included) sounds in it (`tonicHeard`), and the loop key is reported for both groups (phone):

| Loops  | GuitarSet with tonic: n, exact, close | GuitarSet without: n, exact, close |
| ------ | ------------------------------------- | ---------------------------------- |
| 2 bars | 246, 39.6%, 85.8%                     | 114, 6.0%, 73.1%                   |
| 3 bars | 300, 54.2%, 87.8%                     | 60, 0.0%, 72.2%                    |
| 4 bars | 300, 58.4%, 77.4%                     | 60, 9.5%, 76.1%                    |
| 8 bars | 180, 76.6%, 90.6%                     | 0                                  |

A loop without its tonic chord is almost never read in the exact key, as expected; it still lands close about three times in four. With the tonic chord present, 4-bar cuts are close only 77.4% of the time, so not all of the shortfall from 85% is the reference: those loops are the ones a key fix should be judged on. On the synthetic set only 6 cut loops lack the tonic chord.

## Amendment: a bonus for the first chord, not kept (2026-12-06)

A loop as written usually starts on its tonic, so `refineKeysWithChords` was given a bonus for a candidate key whose tonic triad is the loop's first chord, swept at 0.1, 0.25 and 0.5 and judged on the loops written as loops and the GuitarSet loops that contain their tonic chord (phone condition, exact key):

| Start bonus                         | 0           | 0.1         | 0.25        | 0.5         |
| ----------------------------------- | ----------- | ----------- | ----------- | ----------- |
| Written loops, 1 / 2 cycles         | 90.7 / 95.4 | 92.0 / 92.0 | 92.0 / 92.0 | 92.0 / 92.0 |
| GuitarSet with tonic, 2 / 3 bars    | 39.6 / 54.2 | 39.8 / 57.0 | 44.1 / 60.7 | 51.5 / 70.4 |
| GuitarSet with tonic, 4 / 8 bars    | 58.4 / 76.6 | 59.2 / 78.2 | 53.5 / 78.0 | 46.2 / 73.6 |
| GuitarSet all cuts, close, 2 / 4 b. | 81.7 / 77.2 | 81.2 / 77.4 | 81.2 / 77.4 | 81.4 / 80.8 |

On the written loops it trades one piece for another at every weight: E phrygian (Em F Em Dm) becomes E minor instead of A minor, but the pop loop written in F major that starts on vi (Dm Bb F C) becomes D minor. On GuitarSet a small bonus gains one or two points of exact key at 3 to 8 bars and nothing in exact-or-related, the measure short of 85%; larger bonuses lift 2- and 3-bar cuts (up to 16 points at 0.5) but drop 4-bar cuts by 5 to 12 points, because a 4-bar cut from a 12-bar form starts on the tonic less than half the time. Not kept. Whether a loop played from vi should read as the relative minor is a question of what the player means, which these sets cannot settle.

## Outcome of the loop key work (2026-12-06)

The steps above (chord keys as candidates, the 40% tonic-share guard of ADR 0008, the written-loops and tonic-chord reports, the start bonus not kept) close the work on loop keys for now. Re-run on both sets at the close, phone condition, against the first reading:

| Phone condition                 | 2 bars      | 3 bars      | 4 bars      | 8 bars      |
| ------------------------------- | ----------- | ----------- | ----------- | ----------- |
| GuitarSet, exact or related     | 78.7 → 81.7 | 83.2 → 85.3 | 71.8 → 77.2 | 91.0 → 90.6 |
| GuitarSet, exact                | 25.9 → 28.8 | 42.7 → 45.3 | 42.3 → 50.4 | 74.2 → 76.6 |
| Synthetic set, exact or related | 79.1 → 76.7 | 97.2 → 99.4 | 98.9 → 98.9 | 100 → 100   |
| Synthetic set, exact            | 41.8 → 48.6 | 67.7 → 66.8 | 84.0 → 84.0 | 87.2 → 87.2 |

Loops as written (synthetic pop and modal pieces, phone): key exact 93.8%, exact or related 100%. Roman numerals on GuitarSet loops over all lengths: 45.1% → 49.0%. Chords, tempo and bars are unchanged. The file analysis gained from the same rule (GuitarSet key exact 77.5% → 81.9%, numerals 64.0% → 67.1%; synthetic unchanged).

Verdict: the key bar of 85% is now met at 3 and 8 bars and still missed at 2 bars (81.7%) and 4 bars (77.2%). On GuitarSet 4-bar cuts that hold the tonic chord, close is 77.4%, so some of the gap is detection, but no tested rule closed it without losing loops elsewhere. Open: E phrygian (i–II) reads as A minor (iv–V), and fixing it with a start bonus breaks loops played from vi; blues loops on a dominant-seventh tonic are untested, since neither set has one. Real phone recordings are still the missing evidence.
