# 5. Chord detection: beat-synchronous chroma, triad templates, Viterbi

- Status: accepted
- Date: 2026-11-29

## Context

The results page needs a chord timeline, and Roman numerals and cadences (M0.6) are built on it. The gate asks for at least 60% major/minor recall on real recordings. Trained chord models (deep networks, madmom's CRF) are either too heavy for the browser or excluded by their licence, so the detector is the classic pipeline the literature uses as a baseline.

## Decision

- Segment the audio at the beats from the beat tracker, extended to the start and end of the file in steps of the median beat period. With fewer than two beats, use fixed 0.5 s segments. Chords in this music change on beats, so a segment rarely straddles two chords.
- Average the chromagram frames in each segment and score it by cosine similarity against 24 binary triad templates (12 major, 12 minor).
- Label a segment "N" (no chord) when its chroma energy is below 5% of the 90th-percentile segment.
- Smooth with Viterbi: total similarity minus a cost of 0.2 per change of label. Then merge adjacent equal labels.
- Report only major and minor triads for now, the vocabulary the gate is scored on. Sevenths, diminished and suspended chords come later if the explanations need them.

Sweep on the synthetic set (MajMin recall):

| Setting                         | Result                                                  |
| ------------------------------- | ------------------------------------------------------- |
| Switch cost 0 / 0.1 / 0.2       | 98.2% each                                              |
| Switch cost 0.5 / 1 / 2         | 97.0% / 81.8% / 46.4% (holds chords past their changes) |
| Chroma exponent 0.5 / 1 / 2     | 97.0% / 98.2% / 97.6%                                   |
| Silence threshold 1% / 5% / 10% | 97.0% / 98.2% / 98.4%                                   |
| No beats (0.5 s segments)       | 93.4%                                                   |

The synthetic chords are clean, so smoothing has nothing to fix there; 0.2 is kept as the largest cost that loses nothing, since real recordings have passing notes and noise that smoothing exists for. The silence threshold stays at 5%: 10% gains 0.2 points here, but on real music would label quiet passages as no chord.

## Consequences

On the synthetic set: MajMin 98.2%, root 98.2%, against 10.0% for the constant baseline. The remaining error sits at chord changes and at the start and end of the music, where a segment boundary falls a fraction of a beat from the true change. Beat-synchronous segments are worth about 5 points over fixed segments. Chords add little time: a 4-minute 44.1 kHz song still analyses in about 1.6 s in Node.

The set is root-position, one timbre, perfectly in tune, so it says little about real mixes, where the third is often masked and bass notes pull the match. The switch cost and threshold were tuned on the set they are scored on, and need rechecking on real recordings at the gate. A bass-aware template or a chord-transition matrix weighted by the key are the next things to try if real recordings fall short.
