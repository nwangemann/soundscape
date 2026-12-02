# 19. Phrase-aware cadences

- Status: accepted
- Date: 2026-12-01

## Context

Cadences were found from chord pairs alone ([ADR 0006](0006-roman-numerals-and-cadences.md)): every V–I was authentic, every IV–I plagal, every V–vi deceptive. Two gaps followed. Half cadences (a phrase that stops on V) could not be found at all, because they are defined by where a phrase ends. And pop loops reported a "deceptive cadence" on every pass of I–V–vi–IV and a "plagal cadence" on every i–IV of a dorian vamp. The motion is the same, but a listener hears it as part of the pattern rather than as an ending. The explanations only added a note on repeated ones.

Section detection ([ADR 0018](0018-section-detection.md)) now gives the analysis its first idea of where phrases end. Its boundaries are coarse: on the synthetic form pieces, 41% fall within ±0.5 s and 95% within ±3 s, and they often miss by a beat or a whole chord.

## Decision

`findCadences(numerals, phraseEnds)` in `src/core/harmony.ts` reads chord pairs against phrase ends. `analyze()` and the correction path pass the ends of the detected sections (`phraseEndsOf`). With no phrase ends, the whole stretch is one phrase that ends with its last chord.

1. **Repeats are joined first** (`joinRepeats`), so V V I is one V moving to I. The detector already joins repeated chords; the reference numerals did not.
2. **Phrase-final chord** (`phraseFinals`): for each phrase end, the chord whose end lies nearest to it, within 1.5 s. For detected boundaries, when that chord is V and the home chord follows within 0.75 s of the phrase end, the home chord is taken instead. A detected boundary near a V–I change may be early or late, and reading the V–I as a resolution (authentic) is the safer error: without this preference, cadence F drops from 70.5% to 67.8% on the synthetic set and from 46.1% to 41.0% on GuitarSet. Exact phrase ends (`exact: true`, used for the reference) skip the preference.
3. **Half cadence**: a phrase-final V, approached from any chord. It is reported at the start of the V, with the chord before it as `from`.
4. **No cadence across a phrase end**: a pair whose first chord is phrase-final belongs to two phrases. The first phrase has closed already, so a V–I across the boundary is not authentic when the V ended the phrase (the classic period: half cadence, then the answering phrase starts on I).
5. **Authentic** V–I counts anywhere inside a phrase.
6. **Plagal and deceptive inside a loop count only when they end a phrase.** A loop (`inLoop`) is a stretch where a cycle of 2 to 4 chords plays at least twice in a row, with repeats joined. Chords are compared by root and triad, not by numeral, so a key change misplaced inside the loop does not hide it. Outside loops (a hymn's I–IV–I, a deceptive V–vi in a written phrase) they count as before.

The evaluation's reference applies the same rules to the true chords and true phrases, with exact phrase ends. The test set's ground truth gains `phrases`: the end of each pass through each written run of chords, so an 8-bar progression played twice is two phrases. Recordings without phrase annotations fall back to their annotated sections, then to one phrase. Half cadences get their own colour (lilac) on the timeline and in the explanation panel, and an explanation ("the phrase stops on V instead of home, like a comma or a question"). The note on repeated plagal and deceptive cadences is removed: loops no longer report them.

## Consequences

The reference changed (synthetic set: 99 cadences before, 58 now, of which 28 authentic, 5 plagal, 6 deceptive, 19 half; GuitarSet: 540 before, 600 now), so the scores before and after are not directly comparable. On the new reference, the old pair rules score F 49.1% (P 38.6%, R 67.2%) on the synthetic set and the phrase-aware rules F 70.5% (P 67.2%, R 74.1%). On GuitarSet, F rises from 44.6% to 46.1% (P 59.3%, R 37.7%). There, chord and key errors dominate, and each clip is one phrase in the reference. The oracle scores 100%, and nothing else moved on either set.

Most remaining synthetic misses come from section boundaries a whole chord off. If a boundary lands on a loop's I instead of its IV, I becomes phrase-final and the IV–I reads as plagal. If it lands a chord early on a V that should end the phrase, the half cadence is lost. The bundled loop clip in the browser tests shows the first case: its sections end a chord late, so two plagal IV–I remain and no deceptive V–vi does. The resolution preference in rule 2 reads a true half cadence followed by I as authentic (the end of the B section in the AABA piece, and the pop loops that end each pass on V); it still wins overall, because detected boundaries near a V–I change are as often wrong as right. Tighter boundaries (downbeat tracking, snapping to bar lines) would help all of these.

Phrases are approximated by sections. A section of two 4-bar phrases offers only its end, so a half cadence in the middle of it is missed. Phrase detection proper (from downbeats, repetition inside a section, or the melody) would refine this.
