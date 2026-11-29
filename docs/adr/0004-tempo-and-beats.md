# 4. Tempo and beats: autocorrelation with a prior, dynamic-programming beats

- Status: accepted
- Date: 2026-11-29

## Context

The chord detector will average chroma between beats, and the results page will show a tempo. Both need beat times that hold up in the browser without a trained model. madmom's neural beat trackers are excluded by their licence.

## Decision

- Onset strength from spectral flux on log magnitudes, after the same downsampling as the chroma.
- Tempo from the autocorrelation of the onset envelope with a log-normal prior centred on 120 BPM, one octave wide: the usual choice in the literature. A sweep of the centre (90–120 BPM) and width (0.5–1.5 octaves) found no setting that fixed one piece without breaking others.
- Beats by Ellis's dynamic programming, then the tempo refitted from the beats by least squares.
- Pieces with no audible beat (held chords without drums) are not scored for tempo or beats: their only onsets are once a bar, so no answer could be checked.

## Consequences

On the synthetic set: tempo within 4% on 11 of 12 scored pieces, right up to a factor of two on all 12, beat F-measure 97.2%, about 1.7 s for a 4-minute song together with key detection. The remaining error is the choice of metrical level (double or half tempo), the most common failure in beat tracking. The gate counts double tempo as wrong, so real recordings may need a better metrical-level rule, for example using bass onsets or chord-change rate.

While building this, the synthetic arpeggios turned out to put more onset energy on the off-beats than on the beats, so no tracker could find the written beat. The arranger now accents the beat as a player would.
