# 13. Chord and key confidence from score margins

- Status: accepted
- Date: 2026-11-30

## Context

Roman numerals and cadences can only be as good as the key and chords underneath them. On real recordings about a quarter of chord time and a fifth of key time are wrong ([ADR 0011](0011-accuracy-gate-verdict.md)). The app should show where the analysis is unsure, so a listener knows which chords to check by ear and, later, to correct. The measure has to come from the detectors in `src/core`. Adding it must not change any detection result. It also has to mean something: low-confidence results should be wrong more often than high-confidence ones.

## Decision

- **Chords** (`trackChords`): in each beat of a chord, take the chosen label's template score minus the best other label's score. The margin is negative where smoothing held the chord through a beat that another label fits better. Average it over the chord's beats, weighted by length, divide by 0.12 (`confidenceMargin`) and clamp to 0–1. An "N" on quiet beats has a different measure: how far below the silence threshold the beats are, from 0 at the threshold to 1 for silence.
- **Keys** (`refineKeysWithChords`): take the winning key's score lead over the best of its other neighbours (relative, a fifth either way, parallel), using the same score that picks the key. Divide by 0.5 and clamp. A segment without chords uses the lead in profile fit alone. When segments merge, their confidences are averaged by length.
- Both are optional `confidence` fields on `ChordEstimate` and `KeyEstimate`. The scales only set how the margin reads; they do not affect which chord or key is chosen.
- The interface splits confidence into three levels: low below 0.25, medium below 0.5, high from 0.5. Chords at medium are drawn lighter. Chords at low are faded, with a dashed outline, a "(uncertain)" label for screen readers and a line under the timeline that explains the fading. A low main key gets a warning in words under the header.
- `npm run eval` prints accuracy by confidence bin (0–25%, 25–50%, 50–75%, 75–100%): chord MajMin and exact key, pooled over the set by time.

### Alternatives measured

- **N as certain.** At first, "N" on a quiet beat scored margin 1, because silence is a one-hot emission. On GuitarSet, all 42 s of such N were wrong: the decaying tail of the last chord, which the lead sheet still labels. Scoring how far below the threshold the beat is makes those tails unsure.
- **Key from profile correlation alone**, the chosen key's correlation minus the best other of all 24. On GuitarSet it separates right from wrong worse than the refinement margin. Time-weighted AUC is 0.62 against 0.72. Accuracy by thirds of time is 74/67/92% against 61/82/91%.
- **Scales.** Raw chord margins on GuitarSet run from about 0 to 0.15. Accuracy rises from 42% in the lowest tenth of time to 90% at margins above 0.09. A scale of 0.12 puts most real chords across the whole 0–1 range. The first try, 0.2, left almost nothing above 0.75. The scales were chosen by looking at GuitarSet, so the bins there are not an independent test of calibration. The ordering is the claim, not the exact percentages.

## Results

Detection does not change. On both sets, the full analysis (keys, chords, numerals, cadences, tempo, beats) is byte-identical to the previous commit once the confidence fields are removed. GuitarSet: key exact 77.5%, MajMin 72.8%, numerals 63.2%, tempo within 4% 79.4%. Synthetic: key exact 99.2%, MajMin 98.2%, numerals 98.9%, tempo 100%.

GuitarSet (180 clips), share of scored time that is right, by confidence:

| Confidence | Chord MajMin  | Key exact     |
| ---------- | ------------- | ------------- |
| 0–25%      | 55.5% (33.5%) | 60.1% (23.3%) |
| 25–50%     | 71.8% (25.6%) | 66.3% (22.1%) |
| 50–75%     | 86.7% (19.7%) | 86.4% (12.7%) |
| 75–100%    | 88.3% (21.2%) | 90.3% (41.9%) |

The figure in brackets is the share of time in that bin. Both columns rise with confidence. On GuitarSet, a chord marked low is wrong 44% of the time, against 12% for one marked high.

On the synthetic set nearly everything is right, so the bins say little. Chords: 96.6% right at 50–75% and 98.4% at 75–100%, with under 0.2% of time below 50%. Keys: right in every bin except 25–50% (93.4%). 41% of key time is still marked low. Pop loops such as I–V–vi–IV, the fifties progression and vi–IV–I–V are all-diatonic in the relative minor, and every chord gets the same share there, so only the profile term tells the two keys apart. On real recordings that ambiguity costs accuracy. On clean synthetic audio, the profile is enough.

## Consequences

- The UI marks a clean pop loop's key as uncertain. This is honest about the relative-key ambiguity, but it can look odd on an obvious song. Naming the rival key ("E minor fits almost as well") would make the warning more useful. The detector would then have to report the runner-up.
  - Amended 2026-12-01: it now does. Each key segment carries `rival`, the neighbour that scored next best (the longer part's rival when segments merge), and the header and the key explanation name it with how it relates ("G minor (the relative minor, with the same notes) fits almost as well"). On GuitarSet, where the detected key is wrong the rival is the true key 45% of the time, and 56% where the key is also marked low. Detection results are unchanged.
- The margin cannot flag a confident mistake. A diminished triad B–D–F matches the dominant-seventh variant of G clearly (cosine 0.84 against 0.67 for the next label), so it reads as a high-confidence G. This is the known diminished-as-dominant error ([ADR 0010](0010-seventh-chord-templates.md)). Seeing it would need diminished templates or a model of the confusions, not a margin.
- A chord with no third, such as a power chord, scores confidence 0, because major and minor fit it equally.
- Click-to-correct (next) can start from the low-confidence chords.
