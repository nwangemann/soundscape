# 27. Beat phase from where the harmony changes

- Status: accepted
- Date: 2026-12-04

## Context

On GuitarSet the beat tracker gets the tempo right far more often than the beats: in December 2026, 36 of the 180 takes had beats at the right tempo but half a beat off (bossa nova 15, singer-songwriter 8, jazz 7, funk 3, rock 3), and the A minor waltz in the synthetic set did the same. Beat F was 62.5% on GuitarSet and 94.0% on the synthetic set. The bars ([ADR 0024](0024-downbeats-and-meter.md)), the click and the chart all ride on the beats, so a beat on the "and" moves all of them.

The tracker (`trackBeats`, Ellis 2007) puts beats on the strongest onsets at the tempo's period. Bossa nova, strummed singer-songwriter parts and funk accent the off-beats, so the strongest onsets are there. No learned model is allowed (madmom's are non-commercial), and the onset and chromagram code is mirrored in a native port, so the fix should sit beside them, not in them.

## Decision

After tracking, `correctBeatPhase` (`src/core/phase.ts`) chooses between the tracked beats and the same beats moved half a period, by where the harmony changes. Chords and bass notes change on beats far more often than between them, even when the strumming accents the "and".

1. Lay a half-beat grid over the beats: each beat, then the midpoint to the next.
2. Compute a short-frame chroma (2048 samples at the 12 kHz analysis rate, about 170 ms, hop 21 ms) over all notes from C2 to B6, and over the bass alone (C2 to B3), from one pass of FFTs. The analysis chromagram's 340 ms frames span more than a half-beat at common tempi and blur the change.
3. At each grid point, the chroma change is 1 − cosine between the half-beat before and the half-beat after.
4. Per range, z-score the changes and compare the points on the beats with the midpoints: difference of means times √(nOn·nOff / (nOn + nOff)), as `findDownbeats` scores a bar phase. Add the two ranges.
5. When the sum is below −1.5, move the beats to the midpoints, with one more half a period before the first and after the last when inside the audio. Under 8 beats nothing moves.

`analyze()` runs it right after `trackBeats`, so tempo, chords, bars and sections all use the corrected beats. `analyzeLoop` takes its grid from the loop's length and is unchanged.

## Measured

A scratch sweep scored each cue alone and combined, as a whole-take flip, on both sets (beat F; the synthetic figure over the 21 pieces, audible beat or not).

| Cue                                                          | GuitarSet | Synthetic | On-beat takes moved | Off-beat takes fixed |
| ------------------------------------------------------------ | --------: | --------: | ------------------: | -------------------: |
| None (before)                                                |     62.5% |     88.6% |                   — |                    — |
| Onset strength, any band (full, < 150 Hz, < 250 Hz…)         | 59.8–62.0 | 83.9–93.3 |                 1–7 |                  0–2 |
| Analysis chroma change (340 ms frames), one beat each side   |     57.9% |     88.5% |                  31 |                   26 |
| Detected chord starts                                        |     48.0% |     93.3% |                  50 |                   28 |
| Short-frame chroma change, half-beat each side (margin 0.75) |     68.4% |     93.3% |                   6 |                   19 |
| Short-frame + bass chroma change (chosen, margin 1.5)        |     68.6% |     93.3% |                   6 |                   19 |
| Oracle (always the better of the two phases)                 |     78.3% |         — |                   — |                    — |

- **Onsets cannot decide.** Every band, the low strings included, is stronger on the tracked grid on both the right and the off-beat takes: the tracker already followed them.
- **Harmony can, partly.** On the off-beat takes the short-frame chroma change leans to the midpoints, on the right takes to the beats, but the two overlap (bossa nova anticipates chord changes on the "and" of 4, and jazz swing sits a third of a beat off, where a half-beat move cannot help).
- **Weights and margin.** The full range alone peaks at margin 0.75 and falls off fast (67.1% at 1, 65.2% at 1.5). Equal weights for the full and bass ranges sit on a plateau (GuitarSet 68.0–68.6% for margins 1.25–2); the best grid point (bass weight 0.5, margin 1) reached 69.1% but falls off either side. Choosing weights and margin on five of the six GuitarSet players and scoring the sixth gave 67.4%, so about 5 of the 6 points carry over to unseen players.
- **Rejected.** Folding the change over bar periods (6 or 8 half-beats, the downbeat being where changes concentrate) scored 63–67%. Adding a harmonic-novelty curve to the onset envelope inside the tracker, so it pulls beats to chord changes, scored 63.6% at best.

With `analyze()` (`npm run eval`): GuitarSet beat F 62.5% → 68.4% (right 96 → 107, off-beat 36 → 24), downbeat F 48.4% → 54.5%; key, tempo and meter unchanged. Synthetic beat F 94.0% → 99.9% (the waltz now on the beat), downbeat F 93.8% → 99.5%, MajMin 97.9% → 98.3%.

## Consequences

- The phase decision is per take: a take that slips between beat and "and" partway through is not fixed (see the amendment below).
- The remaining 24 off-beat takes are mostly bossa nova and jazz, where the harmony itself moves on or near the "and". A model of the style's rhythm pattern would be needed to go further.
- About one more pass of FFTs over the file; see `docs/architecture.md` for the speed.

## Amendment: swing and beats that slip (2026-12-04)

With the phase step in place, 56 GuitarSet takes at the right tempo still score under 90%. Their phase against the reference, take by take and through each take, falls into two groups:

- **Slips.** About 15 takes, mostly funk, bossa nova and rock, sit on the beat for part of the take and on the "and" for the rest. The tracker steps a beat and a half (or half a beat) once and carries on at the new phase.
- **A steady third of a beat.** The jazz takes and two singer-songwriter takes sit 0.33–0.40 of a beat early throughout: on the swung "and", or the last note of a triplet.

What was tried, scored as beat F with the phase step (GuitarSet 68.4%, synthetic 93.3% over all 21 pieces):

| Change                                                                     |          GuitarSet |          Synthetic | Tempo ramps (one pass: 100, 92, 79, 63) |
| -------------------------------------------------------------------------- | -----------------: | -----------------: | --------------------------------------- |
| Tracker tightness 300 / 1000 / 3000 (default 100)                          | 72.4 / 73.3 / 73.9 | 93.1 / 93.0 / 92.5 | at 1000: 71, 56, 53, 21                 |
| Second tracking pass at a local tempo (median of 17 beats), tightness 1000 |              62.6¹ |              88.2¹ | 100, 91, 80, 63                         |
| The same with the median over 65 or 129 beats                              |         64.3–64.6¹ |              88.2¹ | 99, 52, 18, 18 (129 beats)              |
| Harmony evidence in sliding windows of 8, 16 or 32 beats, half-beat flips  |          66.3–68.4 |          92.8–93.3 | —                                       |
| Harmony evidence at offsets of ⅙ to ⅚ of a beat, best offset per take      |          61.8–64.7 |          79.0–93.2 | —                                       |
| Onset strength a third of a beat after the beat against two thirds         |          56.9–68.9 |          31.4–64.7 | —                                       |

¹ Before the phase step (one pass: 62.5% and 88.6%).

The tempo ramps are click-track chords on every beat with an eighth note between, over 96 beats: 100 → 120, 120 → 90, 90 → 130 and 80 → 140 BPM.

- **Holding the tempo fixes slips only because GuitarSet is played to a click.** A tighter tracker gains 5 points on GuitarSet, but a song that speeds up from 100 to 120 BPM drops from 100% to 71%, and every setting that gained on GuitarSet lost more on the ramps; following a local tempo kept the ramps but gained nothing. Neither scored set has a song whose tempo moves, so the tightness stays at 100.
- **The harmony is too sparse to place a third of a beat, or to decide over a few bars.** In short windows the evidence is mostly noise, and swung jazz changes chords on the beat, the same as at a third of a beat away.
- **The swing onset pattern tells the two jazz groups apart** (strong onsets a third of a beat after a beat on the swung "and", two thirds after on the beat), but triplet arpeggios, waltzes and shuffles show the same pattern, so on the synthetic set it moves beats that were right.

Detection is unchanged. Fixing these needs a tracker that knows the style's rhythm, or a labelled set with tempo changes that a tighter, tempo-following tracker could be tuned on.

## Outcome (2026-12-05)

The phase step, with the compound-feel step that followed it ([ADR 0028](0028-compound-feel.md)), closes the work on beats for guitar. On GuitarSet, beat F went from 62.5% to 71.8% (84.1% at each take's best level and phase), tempo within 4% from 79.4% to 86.7%, and downbeat F from 48.4% to 58.6%. On the synthetic set, beat F is 99.8% and downbeat F 99.3% over 19 pieces. The goal of 80% beat F on GuitarSet was not reached. What is left is the 24 takes still half a beat off, mostly bossa nova that changes chord on the "and" and swung jazz, the beat slips described above, and fast jazz read at half tempo. `estimateTempo` did not change, so loop analysis scores are unchanged.
