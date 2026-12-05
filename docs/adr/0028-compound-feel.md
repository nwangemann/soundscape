# 28. Compound feel from the accents inside the beat

- Status: accepted
- Date: 2026-12-04

## Context

The tempo comb ([ADR 0009](0009-metrical-tempo-comb.md)) credits a beat whose half is also periodic. A song in 12/8, 6/8 or with a triplet feel has three subdivisions to the beat, so the comb prefers a period of two subdivisions, and the tempo reads at three halves of the real one. In December 2026, 14 of the 36 GuitarSet singer-songwriter takes (68–98 BPM) read this way, and singer-songwriter tempo was right on 52.8% of takes. ADR 0009 had tried crediting a third of the lag inside the comb (126–140 of 180 takes against 143), so the fix sits after tracking, as the phase step does ([ADR 0027](0027-beat-phase.md)).

The synthetic set had no compound piece. Two were added first (a 12/8 ballad with drums at 66 BPM and a D minor arpeggio loop at 84 BPM); both read at three halves, like the GuitarSet takes.

## Decision

After the phase step, `correctCompoundBeat` (`src/core/compound.ts`) asks whether the tracked beats are two thirds of a compound beat:

1. Lay a half-beat grid over the beats. Under a compound reading, its points are the triplet eighths, and the real beats are every third point.
2. Take the onset strength at each point: the peak of the onset envelope within two frames (about 20 ms).
3. For each of the three phases, compare the points on it with the rest: z-scored difference of means times √(nIn·nOut / (nIn + nOut)), the statistic the phase step and `findDownbeats` use. Scale it by √(min(n, 192) / n), so a song longer than about the longest tuning take is scored as if it were that long.
4. When the best phase scores above 3, the beats become every third point from that phase. The tempo, fitted to the beats afterwards, becomes two thirds of the tracked one.

Under 8 beats nothing changes. `analyzeLoop` takes its grid from the loop's length and is unchanged; `estimateTempo` and the onset envelope are unchanged, so the native port and loop scores are not affected.

## Measured

A scratch sweep cached each take's onset envelope, short-frame chroma and tracked beats, then scored rules offline (beat F over takes with an audible beat).

| Rule                                                                 | GuitarSet | Synthetic (19) | Takes moved | Wrongly moved |
| -------------------------------------------------------------------- | --------: | -------------: | ----------: | ------------: |
| None (before)                                                        |     68.4% |          93.5% |           — |             — |
| Onset accent every third half-beat, threshold 2.5                    |     71.7% |          96.7% |          15 |    2 + waltz¹ |
| The same, threshold 3 (chosen)                                       |     71.8% |          99.8% |          13 |             0 |
| The same, threshold 3.5                                              |     70.8% |          99.8% |           9 |             0 |
| Threshold 3 with the statistic averaged over windows of 64–96 points | 69.4–70.6 |          99.8% |         3–9 |             0 |
| Phase chosen by the harmony change instead of the onsets             |     71.2% |          99.8% |          13 |             0 |

¹ The A minor waltz scores 2.8: its downbeat accent repeats every six half-beats, which is also every third.

- **Onsets decide this, where they could not decide the phase.** A compound beat accents every third subdivision. Every take moved at threshold 3 was a ×3/2 take; the highest score among the 166 others was 2.6.
- **The harmony cannot tell 3/4 from 6/8.** Both bars span six half-beats of the tracked beats, so chord changes favour every third point in a waltz too. Choosing the phase by the harmony was slightly worse than by the onsets.
- **What did not separate the groups.** Comparing the compound-only accent (the "and" of the tracked beat that a compound beat lands on) with the simple-only beats, or requiring both halves of a six-point cycle to be accented, left the slow singer-songwriter takes (which accent once every six points, like a waltz) on the wrong side. A length-free effect size (mean difference alone) overlapped more than the statistic.
- **Held-out players.** Choosing the threshold on five of the six GuitarSet players and scoring the sixth gave 71.5% (from 68.4%), so about 3 of the 3.4 points carry over. The plateau runs from 2.75 to 3; the waltz bounds it from below.

With `analyze()` (`npm run eval`): GuitarSet tempo within 4% 79.4% → 86.7%, beat F 68.4% → 71.8% (×3/2 takes 14 → 1), downbeat F 54.5% → 58.6%, MajMin 73.2% → 73.5%, cadence F 50.8% → 52.0%; singer-songwriter tempo 52.8% → 88.9%, beat F 49.6% → 66.5%. Synthetic (23 pieces): tempo 89.5% → 100%, beat F 93.5% → 99.8%, downbeat F 92.5% → 99.3%, MajMin 97.8% → 98.4%; the waltzes are unchanged. Speed unchanged at 1.9 s per 4-minute song.

## Consequences

- A 3/4 song whose accents fall every third half-beat, or a 6/8 song with weak accents, sits close to the threshold: the A minor waltz scores 2.8 against 3. The margin on both sides is small, and the decision is per song.
- Of the 13 takes moved, 11 now score over 90%; two 68 BPM takes land partly on the wrong third (56% and 69%), and one (00_SS1-68-E) is moved onto the wrong third altogether.
- Bars follow: `findDownbeats` reads the moved takes in 4 at the dotted beat, as annotated. Only meters of 3 and 4 are read, so 6/8 (two dotted beats a bar) reads as 4.
- The analysis does not report the feel. A "12/8" or "triplet feel" label for the click and the chart would need `compound` passed out of `analyze()`.
