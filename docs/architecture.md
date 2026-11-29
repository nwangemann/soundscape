# Architecture

## Layers

- `src/core`: pure TypeScript. Pitch maths, signal features, key, chord and beat detection, theory rules. No React and no DOM, so everything here runs and is unit-tested in Node, and the evaluation scripts call the same code the app does.
- `src/worker` (from milestone 1): runs `src/core` on decoded audio in a Web Worker, so the interface stays responsive during analysis.
- `src/ui` (from milestone 1): upload, progress and the results page.
- `src/testset`: the synthetic test set. Progressions written as data, expanded to exact ground truth, arranged into notes and rendered by a small additive synth. Pure TypeScript like `src/core`, and only used by tests and scripts, never by the app.
- `src/eval`: scoring. Metrics compare an analysis with the ground truth; analyzers are what gets scored. Used by tests and scripts only.
- `scripts`: Node scripts. `render-testset.ts` writes the test set to audio; `eval.ts` scores an analyzer on it.

## Core modules

- `analysis.ts`: the shape of a result (`Analysis`: key segments, chord segments, tempo, each optional) and `analyze(audio)`, the entry point the app and the evaluation both call. It returns nothing yet; detectors are added to it one at a time.
- `pitch.ts`: MIDI note ↔ frequency in equal temperament (A4 = 440 Hz by default), pitch class of a note or frequency, and pitch-class names. The synth uses it to render notes; chroma features use it to sort spectral energy into the twelve pitch classes.

- `mode.ts`: the seven diatonic modes, their scales, and keys (`parseKey("D dorian")`).
- `chord.ts`: chord qualities as intervals, named with Harte shorthands (`maj`, `min`, `7`, `hdim7`…) so labels such as `G:7` match the syntax MIREX chord evaluation uses.
- `roman.ts`: Roman numeral → chord in a key. Degrees count in the key's own scale ("VI" in A minor is F, "VII" in G mixolydian is F); case sets major or minor; `b`/`#` shift the root; diminished vii in minor takes the raised leading tone; "V7/V" reads the numeral in the major key of its target.

## Test set

`npm run testset` renders 16 pieces into `testset/` (git-ignored, about 27 MB, 10 s): for each piece a mono 16-bit WAV at 22 050 Hz and a JSON file with the exact answers.

- **Pieces** (`src/testset/pieces.ts`): cadences in major and minor, secondary dominants, pop loops (including a borrowed iv and chords every half bar), dorian, mixolydian and phrygian vamps, a pivot-chord modulation and a whole-step lift. 76–132 BPM, 4/4 and 3/4, 24–56 s each.
- **Format**: a piece lists sections, each a key and a line of Roman numerals with optional lengths in beats (`"I vi ii:2 V7:2"`, default one bar).
- **Ground truth** (`score.ts`): key segments, chords with start and end times, Harte label and the numeral as written, every beat and downbeat, tempo and metre. The music starts after 0.5 s of silence and ends with a 1.5 s tail.
- **Arrangement** (`arrange.ts`): the bass plays the root in C2–B2; upper voices take the close-position inversion nearest the previous chord, in G3 upward. Textures are held chords, chords struck on every beat, or eighth-note arpeggios; some pieces add kick, snare and hi-hat. No note starts outside its chord, and only the 80 ms release rings into the next one.
- **Synth** (`synth.ts`): each note is ten slightly inharmonic, decaying harmonics; drums are shaped noise and a pitch-swept sine. Output is deterministic and peak-normalised.
- **WAV** (`wav.ts`): writes 16-bit PCM; reads 16-bit PCM and 32-bit float, so the harness can load the set and other WAV files.

Limits: every chord is in root position, played by one timbre, perfectly in time and in tune. The set measures whether detection works in principle; real recordings test whether it survives real mixes.

## Evaluation

`npm run eval` scores `analyze()` on the rendered test set (run `npm run testset` first) and prints one row per piece, a summary per style, an overall line and the speed. `-- --analyzer oracle` scores a copy of the ground truth, which must come out at 100% and so checks the harness; `-- --analyzer constant` (always C major, a C chord, 120 BPM) is the floor a detector has to beat. `-- --json <file>` also writes the full report.

The metrics follow MIREX conventions so scores compare with published results:

- **Key**: scored second by second over the music, so a modulation counts in proportion to its length. Modes are read as major or minor (lydian and mixolydian as major, the rest as minor). Reported as the share of time in exactly the right key, the share that is "close" (right key, a fifth either way, or the relative key), and the MIREX weighted score: exact 1, a fifth above 0.5, relative 0.3, parallel 0.2.
- **Chords**: weighted chord symbol recall on the major/minor vocabulary ("MajMin"). Sevenths count as their triad; silence before and after the music is "N" and must be labelled as no chord; diminished, augmented and suspended reference chords are left out. Also reported: root accuracy over the whole file. Totals are weighted by duration.
- **Tempo**: right if within 4% of the reference (the go/no-go threshold); double, half, triple and third tempo are reported separately as octave errors.
- **Speed**: analysis time per minute of audio, projected to a 4-minute song.

Baseline on the synthetic set (constant analyzer): key exact 15.9%, MajMin 10.0%, tempo 12.5%.

## Testing

- Unit tests (`*.test.ts` next to the code) cover `src/core`.
- `e2e/smoke.spec.ts` builds the app, serves it with `vite preview` and checks it loads in Chromium.
