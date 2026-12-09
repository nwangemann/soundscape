# soundscape

[![check](https://github.com/nwangemann/soundscape/actions/workflows/check.yml/badge.svg)](https://github.com/nwangemann/soundscape/actions/workflows/check.yml)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

**The music theory of your recording.** Drop in an audio file and get a readable breakdown: key and mode, tempo and meter, a chord timeline with Roman numerals, cadences, sections, and plain-language explanations of what the harmony is doing. Everything runs in your browser; the file never leaves your device.

**[Try it live](https://nwangemann.github.io/soundscape/)** (press "Try a sample" if you have no file to hand).

![soundscape showing the key, tempo, chord timeline, melody and explanations for a guitar recording, over its glowing waveform background](docs/screenshot.png)

## What it does

- **Reads the harmony.** Key and mode (with key changes mapped over time), tempo, bars and meter, chords named with their Roman numerals, and authentic, plagal, deceptive and half cadences.
- **Finds the form.** Sections are shown as labelled bands above the timeline, so a repeated verse or chorus reads as the same letter.
- **Explains it.** A panel describes borrowed chords, secondary dominants, key changes and cadences in plain words. Each explanation opens a short "Why this works" lesson with an example to hear, and a circle of fifths follows the music as it plays.
- **Shows its confidence.** Uncertain chords are shaded, and an uncertain chord or key is flagged in words, naming the rival reading ("G minor, the relative minor, fits almost as well").
- **Lets you correct it.** Click a chord, the key or the meter to change it; numerals, cadences and explanations update at once, with undo.
- **Helps you practise.** Loop a section or a run of chords, slow down to half speed at pitch, add a click track or a simple chord backing in time with the recording, count in one bar before playing, and tap the beat when the detected tempo is wrong.
- **Reads scores too.** MIDI and MusicXML files (plain or compressed `.mxl`) are analysed exactly, from their notes.
- **Exports.** Print a chord chart (or save it as PDF) and download the chords as a MIDI file.
- **Looks like the song, or not.** The shape of the recording glows behind the page as a slowly breathing waveform. A button in the corner swaps it for a drifting dot grid, a spotlight that follows the mouse, a turning ring of glass cards, water that ripples where you press, or a plain page; every background holds still when the system asks for reduced motion.
- **Sketches the melody (beta).** A lane under the chords shows the top line heard by Spotify's Basic Pitch model, run on the device.

## Privacy

The app uploads nothing and makes no API calls. Decoding, analysis and the melody model all run in the browser, in Web Workers. A browser test asserts that the page requests nothing but its own files while it works.

## How well it works

The detectors (key profiles, chroma, chord templates, beat tracking, section finding) are written in this repository, not taken from a library, and every change to them is measured. `npm run eval` scores them on two sets: a synthetic set rendered from known progressions, with exact ground truth, and GuitarSet, 180 real takes of solo acoustic guitar with expert annotations.

| Measure                                  | Synthetic set | GuitarSet |
| ---------------------------------------- | ------------- | --------- |
| Key, exact                               | 99.6%         | 81.9%     |
| Key, exact or closely related            | 99.8%         | 92.2%     |
| Chords, major/minor recall               | 98.4%         | 73.5%     |
| Roman numerals                           | 99.2%         | 67.1%     |
| Tempo within 4%                          | 100%          | 86.7%     |
| Beats (F-measure)                        | 99.8%         | 71.8%     |
| Downbeats (F-measure)                    | 99.3%         | 58.6%     |
| Melody notes (F-measure, 180 solo takes) | 89.2%         | 81.8%     |

A four-minute song analyses in under two seconds on a laptop.

Known limits, stated plainly:

- Real recordings are harder than synthetic ones. About a quarter of chord time on solo guitar is wrong, which is why the app shades uncertain chords and makes every chord correctable.
- Bars depend on the beats. On real recordings about half the bar starts are right (nearly nine in ten where the beats are right); the app says when bars are a guess and lets you set them.
- Fast jazz is often read at half its tempo, and a waltz with an accent every third eighth note could be read as 6/8; jazz and funk chords score lower than rock and pop.
- Dense full-band mixes have not been scored yet: five Creative Commons mixes are set up for evaluation and await hand labels.
- Short loops (`analyzeLoop` in `src/core`, for a recorded loop rather than a whole song) get the key exact or closely related about four times in five at 2 and 4 bars and nine in ten at 8 bars on GuitarSet. A two-bar cut from the middle of a song often does not show the song's key; loops played as loops, from their first chord, do much better.
- The melody lane needs graphics acceleration (WebGL) and works best on one instrument or a clear lead.

The reasoning and measurements behind each choice are in the [decision records](docs/adr/).

## Stack

- React 19 for the interface; analysis in plain TypeScript (`src/core`), run in a Web Worker
- Spotify's Basic Pitch model (TensorFlow.js on WebGL) in a second worker for the melody, loaded only after the chords are shown
- Vite 8, TypeScript 7 (strict), oxlint, Prettier
- Vitest for unit tests, Playwright for end-to-end tests against the production build

## Run it

Requires Node 24 or later.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Test and evaluate

```bash
npm run check      # types, lint, formatting, unit tests, docs
npm run test:e2e   # production build in headless Chromium
npm run testset    # render the synthetic test set to testset/
npm run eval       # score the analysis on it
```

The evaluations on real recordings (GuitarSet, the Free Music Archive mixes and the melody) need downloaded data; see [docs/data-sources.md](docs/data-sources.md).

## Docs

- [Architecture](docs/architecture.md)
- [Decisions (ADRs)](docs/adr/)
- [Standards](docs/standards.md)
- [Dependencies](docs/dependencies.md)
- [Data sources](docs/data-sources.md)
- [Changelog](CHANGELOG.md)
- [How it was built with an AI agent](docs/ai-workflow.md)

## Data

| Source                                                                | What the app uses it for                                                          | Terms                                 |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------- |
| [GuitarSet](https://doi.org/10.5281/zenodo.3371780)                   | One 33 s take ships as the sample recording; the full set is used for evaluations | CC BY 4.0, credited beside the button |
| [Basic Pitch](https://github.com/spotify/basic-pitch) model (Spotify) | Melody transcription, run in the browser                                          | Apache 2.0                            |
| [Free Music Archive](https://freemusicarchive.org/), five tracks      | Evaluations only; not committed or shipped                                        | CC BY 4.0, each credited              |

The app analyses your own files on your device and calls no API; evaluation data is downloaded locally by scripts. Details are in [docs/data-sources.md](docs/data-sources.md), credits in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Licence

MIT. Third-party data and assets are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
