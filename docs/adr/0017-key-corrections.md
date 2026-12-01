# 17. Key corrections

- Status: accepted
- Date: 2026-12-01

## Context

Every Roman numeral, cadence and explanation is counted from the key, and the key is where the detector is least sure on real recordings: on GuitarSet it is exact 77.5% of the time, and most misses are the relative key or a fifth away ([ADR 0008](0008-chord-aware-key.md)). Chord corrections ([ADR 0014](0014-chord-corrections.md)) deliberately leave the key alone, so a listener who knows the key had no way to fix the numerals short of correcting chords one by one. The low-key warning already names the rival key ([ADR 0013](0013-confidence-from-score-margins.md), amended).

## Decision

- **The listener sets the key per segment.** "Change key" under the header opens a small form with a tonic and a mode for each detected key segment. Segment boundaries stay as detected; moving a modulation is not offered.
- **One undoable list.** Key edits (`setKey`, `resetKey`) go in the same edit list as chord edits, so Undo walks back through both in the order they were made. The corrected analysis applies key edits first, then recounts numerals and cadences from the corrected chords in the corrected keys.
- **A set key is certain.** It gets confidence 1 and no rival, so the warning and the tentative wording disappear, and the header marks it "set by you". Equal neighbouring keys after a correction read as no change of key.
- **Offer, never switch.** When at least two chords the listener corrected in a segment are diatonic in a neighbouring key and fewer are in the detected one, a line offers that key with a button. The key never changes without the listener's click: a few corrected chords are evidence, not proof (a borrowed chord or a secondary dominant would also leave the key). Only neighbours (relative, a fifth either way, parallel) are considered, the keys the detector confuses.

## Consequences

- A listener can fix the commonest detection error, the relative key, in two clicks, and every numeral and explanation follows.
- Detection is unchanged; corrections are not fed back into the evaluation.
- The suggestion counts only diatonic fits of corrected chords. It cannot tell a modulation from a passage of borrowed chords, which is why it only offers.
- Modal keys can be kept but not chosen: the mode list offers major, minor and the detected mode. A mode detector would widen it.
