# 3. Key detection: Krumhansl profiles, Viterbi tracking, third test

- Status: accepted
- Date: 2026-11-29

## Context

The key has to be found from audio, in the browser, fast, and it may change during a song. The standard approach correlates a pitch-class profile of the music with template profiles of each key. Two template sets are common: Krumhansl–Kessler (listening experiments) and Temperley (corpus counts).

## Decision

- Our own chromagram: downsample to 11–12 kHz, FFT frames of 0.34 s, fold C2–B6 into twelve pitch classes.
- Krumhansl–Kessler profiles, chosen by measurement: 86% exact on the synthetic set against Temperley's 74%. Temperley's profiles name the parent major scale for modal music, for example C major for G mixolydian.
- Local keys from 8 s windows, joined by a Viterbi pass with a fixed cost per key change, so modulations are found without chromatic chords causing false ones.
- After tracking, the mode of each segment is set by its stronger third above the tonic. This fixed dorian, which the profiles read as major, without changing any other piece.
- Only major and minor are reported. Modal names (dorian, mixolydian) need the chords and come with the theory layer.

## Consequences

92.2% exact and 99.6% close on the synthetic set, in under a second for a 4-minute song. Parameters were picked on the same 16 pieces they are scored on, inside a range where results were flat, so the real test is the recordings at the go/no-go gate. Known weaknesses: music full of secondary dominants can read a fifth away, and key changes are found a few seconds late.
