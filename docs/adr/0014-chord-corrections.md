# 14. Chord corrections in the interface

- Status: accepted
- Date: 2026-12-01

## Context

On real recordings about a quarter of chord time is wrong ([ADR 0011](0011-accuracy-gate-verdict.md)), and the timeline already shows which chords the detector was unsure of ([ADR 0013](0013-confidence-from-score-margins.md)). A listener who hears a different chord should be able to say so and see the Roman numerals and cadences follow, without the audio being analysed again.

## Decision

- **Theory in `src/core/correction.ts`.** `correctChord` replaces one chord, keeps its time span and marks it `userSet` with confidence 1: the listener's ear outranks the template match. `reharmonize` recomputes the numerals (`labelNumerals`) and cadences (`findCadences`) from the corrected chords. Both are pure and run on the main thread; the work is a few microseconds for a song.
- **Keys stay as detected.** The chord-aware key step (`refineKeysWithChords`) also weighs the chromagram, which the worker does not send back, so rerunning it would mean keeping or recomputing the chroma. One corrected chord seldom outweighs the rest of a piece's evidence, and a key that moved under the listener while they fixed a single chord would be surprising. Tempo and beats do not depend on the chords.
- **State in `src/ui/corrections.ts`.** Corrections are an ordered list of edits (set a chord, or reset one to the detected chord) held by the results for one file. The corrected analysis is the detected one with the edits folded over it, so undo drops the last edit, a reset is itself undoable, and a new file starts with none.
- **Interaction.** Clicking a chord still seeks to it, and also selects it and opens a small form under the timeline: root, quality (major, minor, dominant 7, major 7, minor 7, diminished, or no chord), Apply, Reset to detected and Close. The chord list is a single tab stop with arrow keys, Home and End; Enter or Space selects; Escape closes the form and returns focus to the chord. A line above the form, a polite live region, reads out the chord, its numeral and whether the listener set it. Corrected chords are drawn solid with a green outline and a corner marker, labelled "(set by you)" for screen readers.

## Consequences

- Corrections live only in memory for the open file; nothing is saved or sent anywhere.
- The key shown in the header never changes from a chord correction. If listeners correct many chords toward another key, offering a key correction is the next step, not rerunning detection. (Done: [ADR 0017](0017-key-corrections.md).)
- Corrections are not fed back into the evaluation; they are a listener's tool, not ground truth.
- Amended 2026-12-01: a correction can leave two equal chords side by side. Numerals and cadences are now counted from the chords with such runs joined (`mergeRepeats`), and the timeline marks the later block as held. The chord list itself is not merged, so edit indices stay valid and each block can still be corrected or reset on its own.
