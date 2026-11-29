# 2. Synthetic test set rendered by our own synth

- Status: accepted
- Date: 2026-11-29

## Context

Detection has to be measured before any interface is built. Measuring needs audio with known answers: key, chords with exact times, beats and tempo. Hand-labelled real recordings are slow to annotate, carry licence terms, and their labels are themselves uncertain. A General MIDI SoundFont would sound more realistic but is a download with its own licence.

## Decision

- Write test progressions as data (keys and Roman numerals with lengths in beats) and render them with a small additive synth in `src/testset`, run by `npm run testset`.
- Generate the ground truth from the same data as the audio, so it is exact by construction.
- Do not commit the rendered audio. It is deterministic, takes about 10 seconds to rebuild, and stays out of the repository's size.
- Label chords with Harte shorthands (`C:maj`, `G:7`), the syntax MIREX chord evaluation uses.

## Consequences

- No downloads and no third-party licences for the spike.
- The audio is cleaner than real music: root-position chords, one timbre, exact timing and tuning. Good scores here are necessary but not enough. The go/no-go gate also needs real recordings (public domain or CC-licensed and hand-annotated) and possibly a SoundFont rendering of the same data. Both need a source chosen first.
