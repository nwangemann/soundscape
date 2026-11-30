# 10. Seventh-chord templates

- Status: accepted
- Date: 2026-11-30

## Context

On GuitarSet, chord recognition reached 85% MajMin on rock and singer-songwriter, but only 46% on funk and 48% on jazz ([ADR 0007](0007-first-real-recordings-guitarset.md)). The lead sheets mostly write triads. Jazz and funk players voice those chords with sevenths and extensions, though. Against a plain triad template, a Cmaj7 (C–E–G–B) fits E minor (E–G–B) as well as C, and a G7 pulls toward neighbouring triads. The switch cost of 0.2 was set on the synthetic set, where smoothing had nothing to fix ([ADR 0005](0005-chord-detection.md)).

## Decision

- Each of the 24 major and minor labels gets seventh-chord variants: the major seventh (weight 0.5) and the minor seventh (weight 0.75) over a major triad, and the minor seventh (weight 0.5) over a minor triad. A label scores its best-matching variant (`chordTemplates` in `src/core/chords.ts`). The output stays major or minor triads: whether the seventh is reported correctly has not been measured.
- The switch cost drops from 0.2 to 0.15.

## Consequences

| Measure        | Synthetic before → after | GuitarSet before → after |
| -------------- | ------------------------ | ------------------------ |
| Chords MajMin  | 98.2% → 98.2%            | 66.6% → 72.8%            |
| Chord root     | 98.3% → 96.4%            | 70.5% → 77.6%            |
| Key exact      | 99.2% → 99.2%            | 72.0% → 77.5%            |
| Roman numerals | 98.9% → 98.9%            | 56.3% → 63.2%            |
| Cadence F      | 100% → 98.8%             | 42.7% → 47.6%            |

By style on GuitarSet: jazz 48.0% → 60.3%, funk 45.9% → 55.8%, bossa nova 59.3% → 68.7%. Rock and singer-songwriter gain about a point. Better chords also feed the chord-aware key ([ADR 0008](0008-chord-aware-key.md)). Speed is unchanged.

One synthetic piece got worse. In the G minor piece, the leading-tone chords vii°7 (F♯–A–C–E♭) and ii° now match the dominant-seventh variant of D and F. The roots come out wrong, and the vii°7–i step reads as an extra V–i cadence. Musically, vii°7 is a dominant chord without its root, but it is still a regression. MajMin is unaffected because diminished chords are outside its vocabulary.

A sweep over both sets chose the weights: seventh weights 0–1, a sixth variant, bass-register weighting, compression, and switch costs 0.05–0.4. GuitarSet MajMin stays at 72–73% around the chosen point. The two player halves score 72.8% each. Rejected options:

- **Bass weighting:** a bonus for the root's energy in the 65–196 Hz range. It helped bossa nova (up to 74.6%), cost funk, and gave less overall.
- **Compressed chroma** (exponent 0.5–0.75): gained half a point on GuitarSet and lost up to 1.8 points on the synthetic set.
- **A sixth variant:** no gain.
- **Diminished labels:** 12 extra labels, with diminished, half-diminished and diminished-seventh variants, scored at 0.85–1 times their similarity. They recovered only part of the synthetic root loss (97.3%) and cost GuitarSet MajMin 0.3–4 points.
- **A lighter dominant weight:** every non-zero weight showed the same synthetic regression. Dropping the dominant variant entirely kept synthetic root but scored 69.1% MajMin on GuitarSet.
