# soundscape

The music theory of your recording. Drop in an audio file and get a readable breakdown: key and mode, tempo, a chord timeline with Roman numerals, cadences, and plain-language explanations of what the harmony is doing. MIDI and MusicXML files work too, analysed exactly from their notes. Print the chords as a chart, or download them as a MIDI file. Analysis runs in your browser; the file never leaves your device.

> Status: early development. The first milestone is an accuracy spike: measure key, chord and tempo detection against a test set with exact ground truth before building any product interface. The synthetic test set (`npm run testset`) and the evaluation harness (`npm run eval`) are in place; key detection (99% exact), tempo and beat tracking (tempo right on all 12 pieces), chord detection (98% major/minor recall), and Roman numerals and cadences on top of them work on it. The analysis also finds the form (where sections start and which ones repeat), with boundaries within a bar or two on the synthetic form pieces; a strip above the chord timeline shows the sections as labelled bands that seek to their start when clicked, and when the key changes another strip maps the keys over time, each change labelled by how it relates to the one before (dominant, relative minor…) and linked to its explanation. On real recordings (GuitarSet, solo guitar), chords reach 73% major/minor recall, the exact key 78% and tempo 79% (92–100% on steady duple grooves, about half on triplet-feel songs), and a 4-minute song analyses in under 2 s. That passes the go/no-go gate ([ADR 0011](docs/adr/0011-m0-gate-verdict.md)), provisionally until five full-band mixes are labelled by ear and scored. The first product milestone has started: drop an audio file on the page or pick one, and the app decodes and analyses it in a Web Worker on the device, with progress, plain-language errors for files it can't read, a results header with the key and mode (noting any change of key), the tempo and how long the analysis took, and a chord timeline under a player for the file: chord names with Roman numerals beneath, cadences flagged (including half cadences where a section ends on V; plagal and deceptive motions inside a repeating loop count only at a section end), a playhead that follows playback, and click-to-seek. A chord you hear differently can be corrected from a small editor (mouse or keyboard); the Roman numerals and cadences update at once, corrected chords are marked as yours, and changes can be undone or reset. The key can be corrected the same way, and the app offers a key when your chord corrections fit another one better. The app also finds the bars and the meter from where the harmony changes: bar lines cross the timeline, sections start on a bar, and the printed chart is laid out four bars to a line. Bars are only as good as the beats, so they are often wrong on real recordings (on GuitarSet about half the bar starts are right, nearly nine in ten where the beats are right); the header says when they are a guess, and you can set the beats per bar, halve or double the beat, or say "a bar starts here" on a chord, all undoable. A practice bar under the player plays and pauses, loops a section or a run of chords (snapped to the bars), slows the music to as little as half speed at its own pitch, and adds a click on the beats and a simple chord backing (the chords as you corrected them, struck on the beats) with a song-to-chords balance; in Chromium the click lands within a couple of milliseconds of the music at full and half speed. Under the timeline, a panel explains the harmony in plain words: the key, borrowed chords, secondary dominants, chromatic chords and cadences, each with what it does for a listener; clicking one jumps to its chord, and the explanations follow a correction. They come from rules and templates on the device, and say they are tentative where the key or a chord is uncertain. Behind each one, a "Why this works" card teaches the idea in a few sentences with an example progression to read and hear, and a button to hear it in the song. Beside the explanations, a circle of fifths shades the six chords of the key at the playhead, highlights the chord sounding and traces the recent chord changes; each chord the music plays jumps to its next time. Chords and the key are shaded by how sure the analysis is, with a plain-language warning where another chord or a related key fits almost as well (naming the key, such as "E minor, the relative minor"); on real recordings, chords marked uncertain are right about half the time and the clearest ones nearly nine times in ten. Under the chords, a melody lane (beta) shows the highest notes Spotify's Basic Pitch model hears, detected on the device after the chords appear; it needs graphics acceleration and works best on one instrument or a clear lead (on 180 solo guitar takes: note F 81.8%, top line 84.5%). No file to hand? "Try a sample" analyses a bundled 33-second recording of rock rhythm guitar (from GuitarSet, CC BY 4.0). Browser tests check that the page fetches nothing but its own files while it works, and run the whole path on that sample.

## Stack

- React 19 for the interface; analysis in plain TypeScript, run in a Web Worker
- Notes for the melody from Spotify's Basic Pitch model (TensorFlow.js on WebGL) in a second worker, loaded only after the chords are shown
- Vite 8, TypeScript 7 (strict), oxlint, Prettier
- Vitest for unit tests, Playwright for browser tests (upload, analysis, chord timeline, sections strip, bar lines and bar corrections, confidence shading, chord corrections, explanations and teaching cards, the circle of fifths, MIDI and MusicXML import, export, the melody worker and lane, the bundled sample, no network use)

The analysis (key profiles, chroma, chord templates, beat tracking) is written in this repository, not taken from a library; see [docs/architecture.md](docs/architecture.md).

## Run it

Requires Node 24 or later.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Check it

```bash
npm run check      # types, lint, formatting, unit tests, docs
npm run test:e2e   # production build in headless Chromium
npm run testset    # render the synthetic test set to testset/
npm run eval       # score the analysis on it
npm run import:guitarset && npm run eval -- --set realset/guitarset   # real recordings; see docs/data-sources.md
npm run import:fma -- --download && npm run eval -- --set realset/fma   # labelled full-band mixes
npm run build && npm run eval:melody   # melody notes and line, in Chromium on the GPU
```

## Docs

- [Architecture](docs/architecture.md)
- [Decisions (ADRs)](docs/adr/)
- [Standards](docs/standards.md)
- [Dependencies](docs/dependencies.md)
- [Data sources](docs/data-sources.md)
- [How it was built with an AI agent](docs/ai-workflow.md)

## Licence

MIT. Third-party data and assets are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
