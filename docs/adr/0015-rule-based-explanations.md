# 15. Rule-based explanations

- Status: accepted
- Date: 2026-12-01

## Context

The point of soundscape is explaining the harmony of the listener's recording, not only labelling it. The analysis already names each chord as a Roman numeral with a function (diatonic, secondary, borrowed, chromatic) and finds authentic, plagal and deceptive cadences ([ADR 0006](0006-roman-numerals-and-cadences.md)). It also knows how sure it is of each chord and key ([ADR 0013](0013-confidence-from-score-margins.md)). The explanations must run on the device with no network calls, follow a chord correction at once ([ADR 0014](0014-chord-corrections.md)), and be testable sentence by sentence.

## Decision

- **Templates and rules, no language model.** `explain(analysis)` in `src/core/explain.ts` is a pure function of the analysis. Each rule fills a fixed template with names from the key and chord, so the text is exact, unit-tested and identical on every run. It is recomputed from the corrected analysis, like the numerals.
- **What it explains.** The home key (major, minor, or a mode by the note that sets it apart), each change of key by how the keys relate (dominant, subdominant, relative, parallel, a half or whole step up, or distant), borrowed chords with the colour of the common ones (iv, bVI, bVII, bIII in major; IV, ii and the Picardy third in minor), secondary dominants with their leading tone, chromatic chords with their notes outside the key (the Neapolitan bII by name), and the three cadence types with what each does for a listener.
- **A modal key's own chords are not "borrowed".** Numerals are counted in major or minor, so in G mixolydian F is bVII and would read as borrowed. When the key segment is modal and the chord is in that mode's scale, the explanation says the chord belongs to the mode instead.
- **One explanation per finding.** The same numeral in the same key, or the same cadence, is one explanation listing every place it occurs; the first place is the one to show. Keys come first, then the rest in order of first appearance. Plagal and deceptive cadences that come back three times or more get a note that inside a loop they may not end a phrase. Authentic cadences do not, since written phrases repeat them too.
- **Tentative wording from confidence.** A place is tentative when its key is low (below 0.25), since numerals are counted from the key, or when any chord it rests on is low: the chord itself, the chord a secondary dominant resolves to, or both chords of a cadence. An explanation is tentative, and says so in a closing sentence, only when every place is; otherwise the uncertain places are marked one by one.
- **Note spelling follows the scale.** Notes are spelled by scale degree (the b6 of C is Ab, not G#), and chords whose numeral carries a flat are named with flats. The chord timeline uses the same rule, so the panel and the timeline name chords alike.

## Consequences

- The text covers the patterns the rules know; anything else gets no explanation rather than a guess. Half cadences, pivot chords, pedal points and voice leading would each need a new rule.
- On the synthetic set the explanations match the written harmony when the analysis is right. They inherit its mistakes: a key read wrong turns every numeral, and so every explanation, wrong. The tentative wording covers the cases the confidence catches, and a correction fixes the chords but not the key.
- The detector reports major and minor keys only, so the mode rules apply when a modal key is present in the analysis (the synthetic ground truth, later a mode detector), not yet to detected keys.
- Whether the wording is musically right and readable is for a musician to judge; that check is on the manual list.
