# 8. Chord-aware key

- Status: accepted
- Date: 2026-11-29

## Context

On GuitarSet the profile-based key detector ([ADR 0003](0003-key-detection.md)) found the exact key 58.2% of the time. Most errors were neighbouring keys: the relative key 13.3% of the time, a fifth above 12.7%, a fifth below 4.0%. The excerpts are short and often loop ii–V or IV–I. A pitch-class profile summed over such a loop fits the keys next to the true one almost as well as the true one. The detected chords carry the missing information: which chord the music keeps returning to, and which key makes the chords diatonic.

## Decision

After the chords are detected, re-decide each key segment's tonic (`refineKeysWithChords` in `src/core/key.ts`). The candidates are the segment's key, its relative key, the keys a fifth above and below, and the parallel key. Each one is scored as

0.5 × profile correlation + share of chord time that is diatonic + share of chord time on the tonic triad + 0.1 if the last chord is the tonic.

The best candidate wins. Segment boundaries stay as the Viterbi tracker set them, and neighbouring segments that end up in the same key are merged. Only major and minor chords (including 7, maj7 and min7, read as their triads) count. Segments without any keep their key.

## Consequences

| Measure        | Synthetic before → after | GuitarSet before → after |
| -------------- | ------------------------ | ------------------------ |
| Key exact      | 92.2% → 99.2%            | 58.2% → 72.1%            |
| Key close      | 99.6% → 99.6%            | 88.1% → 89.9%            |
| Roman numerals | 91.7% → 98.9%            | 45.4% → 55.9%            |
| Cadence F      | 97.5% → 100%             | 27.9% → 38.7%            |

Exact key now passes the gate's 70% bar on GuitarSet. The remaining GuitarSet errors: relative 6.4%, a fifth below 6.2%, a fifth above 5.2%, parallel 1.5%, other 8.6%. By style, singer-songwriter reaches 94.0% and rock 80.8%. Jazz (50.8%) and funk (56.6%) remain weak, because their chords are detected worst. On the synthetic set, the secondary-dominant piece that read as G major now reads as C.

The weights came from a grid sweep over both sets (profile 0–2, diatonic 0–1, tonic 0–2, cadence 0–1, ending 0–0.25, with three candidate sets). GuitarSet exact key sits on a plateau of 70–74% around the chosen point. The setting was checked on two halves of GuitarSet split by player: 68.2% on one half and 76.0% on the other, with no single setting clearly better on both. Three variants were dropped:

- A bonus for V–I cadences added nothing once tonic share was in: the cadences are already counted as tonic time.
- Dropping the profile term entirely scored 74.6% on GuitarSet. It also dropped the synthetic set to 74%, because modal and borrowed-chord pieces need the pitch evidence.
- Restricting the candidates to the relative key, or leaving out the parallel key, scored 1–2 points lower.

These weights were tuned on the sets they are scored on. The hand-labelled band mixes will be the first held-out check.

## Amendment: keys of the chords heard (2026-12-06)

The loop analysis ([ADR 0026](0026-loop-analysis.md), amendment of 2026-12-06) showed that the pitch profile can land a third from the key (C major read as E minor), where none of the five neighbours is right. `refineKeysWithChords` now also scores the key of each major or minor chord heard in the segment (C major for C, A minor for Am; sevenths read as their triads), for files as well as loops (`chordKeys`, on by default).

Added without a guard, these candidates broke the D dorian vamp: i–IV (Dm–G) is ii–V in G major, where both chords are diatonic, so G major won and the piece fell from 100% to 0%. The guard: the chord keys are left out when the tracked key's own tonic triad takes at least 40% of the segment's chord time (`chordKeysTonicShare`). A key whose tonic chord is heard that much is not a third away from the truth; the vamp sits at about half.

| Measure (files) | Synthetic before → after | GuitarSet before → after |
| --------------- | ------------------------ | ------------------------ |
| Key exact       | 99.6% → 99.6%            | 77.5% → 81.9%            |
| Key close       | 99.8% → 99.8%            | 90.8% → 92.2%            |
| Roman numerals  | 99.2% → 99.2%            | 64.0% → 67.1%            |
| Cadence F       | 61.0% → 61.0%            | 52.0% → 52.9%            |

Every synthetic score is unchanged. On GuitarSet, thresholds of 0.3–0.5 all score the same (exact 81.9%); 0.2 scores 80.1%, and leaving the chord keys out whenever the tonic is heard at all scores 79.0%. 0.4 sits mid-plateau. The loop analysis takes the same rule; its scores are in ADR 0026.
