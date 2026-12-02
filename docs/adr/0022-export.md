# 22. Export: printed chord chart and chords as MIDI

- Status: accepted
- Date: 2026-12-01

## Context

Once the chords are right (detected, then corrected by ear), a musician wants to take them away: a sheet to play from, and the changes in a DAW or notation program. The app uploads nothing and makes no runtime calls, so both have to be made on the device. A PDF library would be a large dependency for one page of text.

## Decision

- **Printed chart, no PDF dependency.** "Print chord chart" calls the browser's print dialog, which can also save a PDF. The chart (`src/ui/ChordChart.tsx`) is always rendered but hidden on screen. The print stylesheet hides everything else and lays it out in black on white. It follows the analysis as corrected, so chords and keys set by the listener print, marked with `*`; uncertain chords are marked `?` and set in italics.
- **Rows are sections, not bars.** The analysis has beats but no downbeats, so bar lines would be guesses. Each row is one section of the form ("A", "A 2", "B"), and each cell gives the chord, its Roman numeral, how many beats it lasts and the cadence it completes. Without sections there is one row. Silence before the first chord and after the last is left out. The layout is pure TypeScript (`src/ui/chart.ts`) and unit-tested.
- **Chords as MIDI.** "Download chords as MIDI" writes `<name>-chords.mid` with `chordsToMidi` in `src/core/midi.ts` (`@tonejs/midi`, already a dependency). Each chord is a root-position block from G3 up with its root in the bass (C2–B2), struck on every beat it holds and on its own start when that falls between beats. A chord with no beats inside is held whole. "No chord" is silent. The file's tempo is the analysis tempo (120 BPM when unknown), and notes sit at the analysed times in seconds, so the file lines up with the recording even where the beat drifts. It is saved from a `blob:` URL; nothing is fetched.
- **No key signature in the file.** `@tonejs/midi` 2.0.28 encodes key signatures with the wrong offset (it writes C major as 14 sharps), so none is written. A time signature is not written either, as the meter is not detected.

## Consequences

The main bundle now includes the MIDI writer: 261 → 297 kB before compression. A dynamic import would move it to a chunk fetched on click from the app's own origin. That is not worth it yet.

Bar-based charts need downbeat tracking, which is in the plan's ideas. The MIDI file plays the chords in one fixed voicing, not the recording's.
