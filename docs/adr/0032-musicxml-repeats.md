# 32. MusicXML repeats and jumps

- Status: accepted
- Date: 2026-12-07

## Context

[ADR 0021](0021-musicxml-import.md) reads a MusicXML score once, as written: repeat barlines, first and second endings, D.C. and D.S. are not followed. A score with a repeated verse is then analysed and played with the verse once. Its form looks shorter than the song, and its beats, chord chart, click and synth playback don't match what a musician plays. MIDI files are already in played order.

## Decision

- **Expand always, in the reader.** `readMusicXml` lays the measures out in played order. There is no "as written" option: notation programs play back expanded, and the analysis describes what is heard. `Score` keeps its shape, so the analysis, worker and UI are unchanged.
- **A play order first, then the layout.** `playOrder` in `src/core/repeats.ts` is pure. It turns each written measure's marks into the list of written measures as played. The reader then lays out one copy of a measure per entry, with its notes and tempo marks and the time signature of the written measure. Only the first measure can be a pickup.
- **Only the semantic markup is read.** That means `<repeat direction times after-jump>` on barlines, `<ending number>`, and the `<sound>` attributes `segno`, `coda`, `dacapo`, `dalsegno`, `tocoda` and `fine`. Free text such as "D.S. al Coda" in `<words>` without a `<sound>` is not read. Text comes in many languages and spellings, and MuseScore, Dorico and Finale write the `<sound>` attributes. Marks are collected from every part, since programs often write them in the top part only.
- **The usual conventions.**
  - `times` is the total number of plays, 2 by default.
  - A backward repeat with no forward one goes back to the start, or to just after the last finished repeat or set of endings.
  - On pass n, a measure under an ending that doesn't list n is skipped. Ending numbers are comma lists ("1, 2"); ranges ("1-3") are accepted too.
  - After a D.C. or D.S., repeats are not taken again unless marked `after-jump="yes"`, and the last ending of each set is played. "To Coda" and Fine take effect only after a jump.
  - `dalsegno` and `tocoda` find their sign by name (MusicXML 4), or the only segno or coda when no name matches (older files write "yes").
  - Each jump is taken once. Nested repeats aren't standard notation: a forward repeat starts a new section.
- **Degrade, don't fail.** A D.S. or "To Coda" with nowhere to go is ignored, and the music runs on. The play order stops at 20 times the written measures or 10,000 measures, whichever is fewer, so a malformed file can't loop forever. There are no new error messages.

## Consequences

Repeated passages count twice in the key, chords, form and cadences, as they are heard. The play order and the reader are tested with hand-written scores. `npm run eval -- --analyzer repeats` writes each synthetic piece with its returning passages folded into repeats and endings (20 of the 23 pieces fold, 6 with endings), reads it back and analyses it. It scores exactly as `--analyzer musicxml`, piece by piece: key exact 98.3%, close 99.8%, MajMin 99.9%, numerals 98.2%, cadence F 68.5%, beat F 99.3%, downbeat F 100%. An upload e2e test checks the same in the app: a score written with repeats shows the same header and chords as the written-out one.

Getting there exactly took one change to the tempo map. Measure 1 holds the opening tempo mark, so replaying it in a repeat added a tempo segment at the same tempo, and its extra rounding (about 10⁻¹⁴ s) moved one chord boundary in one piece. A tempo mark that keeps the current tempo now starts no new segment.
