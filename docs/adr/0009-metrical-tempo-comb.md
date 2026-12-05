# 9. Metrical comb for tempo

- Status: accepted
- Date: 2026-11-30

## Context

On GuitarSet, tempo was within 4% on only 62.2% of the 180 accompaniment excerpts. The tempo came from the autocorrelation peak of the onset envelope, weighted by a 120 BPM prior ([ADR 0004](0004-tempo-and-beats.md)). Most misses were at another metrical level: two-thirds or four-thirds of the tempo, half, or three halves. Syncopated guitar patterns, such as the bossa nova's 3+3+2 grouping of eighth notes, repeat at a dotted-quarter period. That period can outscore the beat itself when only the beat lag is scored. The synthetic set had one miss, a 76 BPM ballad read at double tempo.

## Decision

Score each candidate beat period by how periodic the levels around it are, not by the period alone:

score(lag) = (A(lag) + 1 × A(lag / 2) + 0.5 × A(2 × lag)) × prior(lag)

A is the onset autocorrelation, linearly interpolated at fractional lags. The prior is log-normal, now centred on 130 BPM with a width of 0.75 octaves. A real beat has periodic eighth notes under it and a periodic half bar above it. A dotted or triplet period lines up only with itself. Beat tracking and the beat-fitted tempo are unchanged.

## Consequences

| Measure         | Synthetic before → after | GuitarSet before → after |
| --------------- | ------------------------ | ------------------------ |
| Tempo within 4% | 11/12 → 12/12            | 62.2% → 79.4%            |
| Any octave      | 12/12 → 12/12            | 69.4% → 86.7%            |
| Beat F          | 97.2% → 99.9%            | 55.9% → 62.5%            |
| Chords MajMin   | 98.2% → 98.2%            | 66.0% → 66.6%            |
| Cadence F       | 100% → 100%              | 38.7% → 42.7%            |

Chords and cadences gain a little because chords are segmented at the beats. Speed is unchanged at 1.6 s per 4-minute song.

By style, tempo is now 100% on bossa nova, 91.7% on funk and rock, 61.1% on jazz and 52.8% on singer-songwriter. Of the 37 remaining misses:

- 14 singer-songwriter excerpts at 68–100 BPM read at three halves of the tempo. These songs have a triplet or compound feel: the annotated beat holds three subdivisions, and the detector counts two beats in its place.
- 11 jazz excerpts at 187 and 200 BPM read at half tempo. That is a natural tapping level at those speeds; they count as right at any octave.
- The other 12 are spread across levels.

The weights come from a sweep over both sets: half and double weights 0–1, a quarter-bar and a bar term, prior centre 100–150 BPM, width 0.5–1.5 octaves. GuitarSet scores 141–145 of 180 for priors of 125–135 BPM at a width of 0.75, so 130 sits in the middle of a plateau. The two halves of GuitarSet, split by player, score 69 and 74. Three variants were dropped:

- Adding the bar terms (four or eight periods) did not help on its own. The best setting with them reached 147 of 180 but missed the synthetic ballad.
- Crediting a triple subdivision, either as an extra A(lag / 3) term or as the larger of A(lag / 2) and A(lag / 3), scored 126–140. It did not fix the triplet-feel excerpts.
- Keeping the 120 BPM prior with the comb scored 128–138, mostly from more half-tempo reads.

Telling compound from simple metre needs more than a periodicity score: the onset pattern within the beat, or the chord rhythm. That work is still open.

Update (2026-12-04): [ADR 0028](0028-compound-feel.md) handles the triplet-feel reads after beat tracking, from the onset accents inside the beat; the comb is unchanged.
