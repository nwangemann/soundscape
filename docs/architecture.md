# Architecture

## Layers

- `src/core`: pure TypeScript. Pitch maths, signal features, key, chord and beat detection, theory rules. No React and no DOM, so everything here runs and is unit-tested in Node, and the evaluation scripts call the same code the app does.
- `src/worker`: decodes a file on the main thread and runs `src/core` on it in a Web Worker, so the interface stays responsive during analysis. Described below.
- `src/ui`: the interface. So far the upload screen, the results header, the chord timeline, chord corrections and the explanations panel, described below; the rest of the results page follows.
- `src/testset`: the synthetic test set. Progressions written as data, expanded to exact ground truth, arranged into notes and rendered by a small additive synth. Pure TypeScript like `src/core`, and only used by tests and scripts, never by the app.
- `src/eval`: scoring. Metrics compare an analysis with the ground truth; analyzers are what gets scored; `guitarset.ts` reads GuitarSet's JAMS annotations; `fma.ts` reads the hand labels for the Free Music Archive mixes. Used by tests and scripts only.
- `scripts`: Node scripts. `render-testset.ts` writes the test set to audio; `import-guitarset.ts` converts GuitarSet's annotations to the same ground truth; `import-fma.ts` downloads the FMA mixes, converts them to WAV and turns their labels into ground truth; `eval.ts` scores an analyzer on either set.

## Core modules

- `analysis.ts`: the shape of a result (`Analysis`: key segments, chord segments, tempo, sections, each optional) and `analyze(audio)`, the entry point the app and the evaluation both call. It reports the key, the chords with their Roman numerals and cadences, the tempo and the beat times, and the sections of the form. An optional `onProgress` callback is called after each of its seven stages (chroma, onsets, beats, chords, keys, harmony, sections), with the share of stages done.
- `mono.ts`: mixes decoded channels to mono by averaging them.
- `dsp.ts`: downsampling to 11–12 kHz (windowed-sinc low-pass, then every 2nd, 3rd or 4th sample), a Hann window and a radix-2 FFT.
- `chroma.ts`: the chromagram. 0.34 s Hann frames every 85 ms; each note from C2 to B6 sums the FFT bins within half a semitone of it, and its amplitude (square root of its energy) is added to its pitch class.
- `key.ts`: key detection, described below.
- `onset.ts`: onset strength by spectral flux. 46 ms frames every 12 ms; each frame sums how much each log-magnitude bin rose since the last; a 1 s moving average is removed and the result scaled to unit variance.
- `beat.ts`: tempo and beat tracking, described below.
- `chords.ts`: chord detection, described below.
- `harmony.ts`: Roman numerals, harmonic function and cadences from the detected keys and chords, described below.
- `sections.ts`: section detection (the form), described below.
- `explain.ts`: plain-language explanations of an analysis from templates and rules. See [Explanations](#explanations).
- `spelling.ts`: note and chord names: `noteName`, `chordName` (lead-sheet names), `usesFlats` (keys written with flats), `degreeName` and `spellAbove` (notes spelled by scale degree, so the b6 of C is Ab), `numeralFlats` (a chord whose numeral has a flat is named with flats).
- `confidence.ts`: the low (0.25) and high (0.5) confidence thresholds shared by the explanations and the interface, and `isLowConfidence`.
- `correction.ts`: a listener's chord corrections. `correctChord` sets one chord (marked `userSet`, confidence 1) and `reharmonize` recomputes numerals and cadences from the chords, keeping the detected keys; `mergeRepeats` joins runs of the same chord first, so a correction that repeats its neighbour reads as one held chord. See [Chord corrections](#chord-corrections).
- `pitch.ts`: MIDI note ↔ frequency in equal temperament (A4 = 440 Hz by default), pitch class of a note or frequency, and pitch-class names. The synth uses it to render notes; chroma features use it to sort spectral energy into the twelve pitch classes.

- `mode.ts`: the seven diatonic modes, their scales, and keys (`parseKey("D dorian")`).
- `chord.ts`: chord qualities as intervals, named with Harte shorthands (`maj`, `min`, `7`, `hdim7`…) so labels such as `G:7` match the syntax MIREX chord evaluation uses.
- `roman.ts`: Roman numeral → chord in a key. Degrees count in the key's own scale ("VI" in A minor is F, "VII" in G mixolydian is F); case sets major or minor; `b`/`#` shift the root; diminished vii in minor takes the raised leading tone; "V7/V" reads the numeral in the major key of its target.

## Analysis worker

The app analyses a file in four steps ([ADR 0012](adr/0012-analysis-worker.md)):

1. `src/worker/client.ts` decodes the file with `OfflineAudioContext.decodeAudioData` at its own sample rate. This runs on the main thread, because workers have no audio context.
2. It copies each channel out of the `AudioBuffer` and transfers the copies to a new module worker, `src/worker/analysis.worker.ts`.
3. The worker mixes the channels to mono, runs `analyze()` and posts a `progress` message after each stage. The messages are typed in `src/worker/protocol.ts`.
4. The worker posts one `result` message (the analysis and the time it took) or one `error` message. The client then closes the worker.

The file is never uploaded, and no part of it leaves the device.

## Upload screen

- `src/ui/Upload.tsx`: the whole page is a drop target, so a file dropped beside the box is analysed instead of the browser opening it. The box is the label of a visually hidden file input, so a click or the keyboard opens the file picker. Only the first of several files is used, and new files are refused while an analysis runs.
- `src/ui/files.ts`: the rules behind the screen, pure TypeScript and unit-tested. `rejectFile` turns away empty files and files that are neither an audio MIME type nor a known audio extension (browsers often leave the type of FLAC and Opus files empty) before anything is decoded. `describeError` turns a failure into a sentence: a decode failure says the file may be damaged or in a format the browser can't decode, running out of memory suggests a shorter excerpt, and a fault inside the analysis passes on its message. `stageLabel` names the step in progress.
- "Try a sample" under the box fetches the bundled sample recording (`public/samples/guitarset-rock-bb.flac`, a 33 s GuitarSet take, CC BY 4.0) from the app's own origin and analyses it as if it had been dropped; its credit and licence sit under the button. `src/ui/sample.ts` holds its path, name and credit ([ADR 0016](adr/0016-bundled-sample.md)).
- `src/App.tsx` shows the progress `analyzeFile()` reports as a bar and a line ("Detecting chords… 50%"), then the results header and the chord timeline.

## Results header

- `src/ui/ResultsHeader.tsx`: once an analysis finishes, shows the file name, the key and mode, the tempo and how long the analysis took. It is a status region, so a screen reader announces it when it appears.
- `src/ui/summary.ts`: the wording, pure TypeScript and unit-tested. `summarizeKeys` names the key segment that covers the most time ("A minor"), spelled as the chords and explanations spell it ("Bb major", not "A# major") and, when there are other keys, adds a note naming them once each in the order they first appear ("modulates to D major and E minor"). `formatTempo` rounds to whole BPM; `formatDuration` gives "1.6 s" under ten seconds, whole seconds under a minute, then minutes and seconds. A missing key or tempo reads "Unknown". The key is shaded by its confidence (see [Confidence](#confidence)); when it is low, a note in words names the rival key and how it relates ("uncertain: E minor (the relative minor, with the same notes) fits almost as well"), or says a closely related key fits almost as well when the analysis names none. The key explanation ends with the same rival.

## Chord timeline

- `src/ui/ChordTimeline.tsx`: under the header, an `<audio>` player for the analysed file and its chords on a horizontal timeline. Each block is as wide as its chord lasts (48 px a second, at least the full width, scrolling sideways for longer files) and shows the chord name with its Roman numeral beneath, coloured when the chord is a secondary dominant, borrowed or chromatic. Cadences are flagged with a line and their type (authentic, plagal, deceptive, half) at the start of the arrival chord. A playhead follows playback, read from the audio clock every animation frame while playing; the chord under it is highlighted (`aria-current`), and the view scrolls to keep the playhead in sight while playing. Clicking a chord seeks to its start. Above the cadence marks, a strip shows the sections of the form (`Analysis.sections`) as labelled bands, one colour per label so repeats match (six colours, reused in turn), with a small count on a repeat ("A 2"); the band under the playhead is outlined (`aria-current`), clicking one seeks to its start, and its accessible name says the label, which time it is heard and its span ("Section A, second time, 0:16 to 0:32"). The strip is left out when the analysis found no sections. When the key changes, a key strip above the sections shows each key segment as a band named by its key, with how it relates to the key before in small type ("G major dominant"); uncertain keys have a dashed edge and keys the listener set a green one, the band under the playhead is outlined, and its accessible name says the key, its span and the relation ("G major from 0:17 to 0:38, the dominant key of C major"). Clicking a key shows its explanation (key or key change): the panel marks it and scrolls it into view, the timeline seeks to the key's start, and the band stays pressed while that explanation is shown, whichever way it was opened. One key all through gets no strip; the header already names it. Each block is shaded by the chord's confidence level (`data-confidence`): high is solid, medium lighter, low faded with a dashed outline and an "(uncertain)" label for screen readers. The tooltip says the level in words, and a line under the timeline explains the fading whenever some chord is low.
- `src/App.tsx` keeps a local object URL of the picked file for the player and revokes it when the next file comes in, so playback reads the file on the device and nothing is uploaded.
- `src/ui/timeline.ts`: the layout and lookups, pure TypeScript and unit-tested. `layoutBlocks` places each chord as a share of the timeline (the audio's duration, or the last chord's end if that is later) and pairs it with the numeral that starts with it; `layoutBlocks` also carries each chord's confidence and level; `blockIndexAt` finds the chord at a time by binary search (the timeline looks 5 ms ahead, because a seek lands a hair before the time asked for); `focusMove` moves keyboard focus along the chords; `flatsAt` says whether the key at a time is written with flats; `cadenceMarks` places and names the cadences ("Authentic cadence, V to I"); `sectionBands` places the sections, clipped to the timeline, with each label's occurrence count and colour index; `keyBands` places the key segments, joining equal neighbours (as a corrected key can make), with the relation to the key before (`keyRelationLabel`), the id of the explanation about it, and whether it is uncertain or set by the listener. `chordName` (from `src/core/spelling.ts`) writes chords as a lead sheet does ("Am", "D7", "Cmaj7", "B°", "Bø7", "N.C." for no chord), with flats in flat keys (Bb, not A#, in F major) and for chords whose numeral has a flat (Ab for bVI in C). A chord with no numeral (no chord, or a diminished or other chord outside major and minor) is spelled from the key at its time.

## Chord corrections

A listener can change a chord they hear differently; numerals and cadences follow without analysing the audio again ([ADR 0014](adr/0014-chord-corrections.md)).

- Clicking a chord seeks to it and selects it (`aria-pressed`); a form under the timeline (`src/ui/ChordEditor.tsx`) offers a root and a quality (major, minor, dominant 7, major 7, minor 7, diminished, or no chord), Apply, Reset to detected and Close. Roots are spelled with flats in flat keys. The chord list is one tab stop: arrow keys, Home and End move along it, Enter or Space selects, Tab reaches the form, and Escape closes it and returns focus to the chord. A polite live region above the form reads the selected chord, its numeral and whether the listener set it ("Chord at 0:04: G (I) · set by you, detected Em"). "Undo last change" sits beside the time line while there is something to undo.
- Corrected chords have `data-source="user"`: solid, with a green outline, a corner dot, a "(set by you)" screen-reader label and "set by you" in the tooltip.
- `src/core/correction.ts` holds the theory (`correctChord`, `reharmonize`, `mergeRepeats`). Numerals are counted from the chords with repeats joined (Em corrected to D after a D is one V, not V then V, and the V–vi cadence there goes away), while the chords stay one per detected span so the edits keep pointing at their blocks. On the timeline the second block of such a run is marked as held (`data-continues`, a quieter name, no numeral, "(held)" for screen readers). Chord corrections never move the key on their own: the chord-aware key step needs the chromagram, which is not kept after the analysis, and one corrected chord seldom outweighs the rest of the piece. The listener sets the key instead (below). Tempo and beats do not depend on chords.
- `src/ui/corrections.ts` holds the state, pure and unit-tested: an ordered list of edits (`set` or `reset` for a chord, `setKey` or `resetKey` for a key segment), `correctionsReducer` (undo drops the last edit, so a reset is undoable too), `applyEdits`, `applyKeyEdits`, `correctedAnalysis` (key edits first, then numerals and cadences from the corrected chords in the corrected keys), and the editor's values (`editorValue`, `chordFromEditor`, `editSummary`). `src/App.tsx` keeps the edits per file (a new file starts clean) and passes the corrected analysis to the header and the timeline.
- Corrections stay in memory for the open file; nothing is saved or sent.

### Key corrections

The listener can set the key too ([ADR 0017](adr/0017-key-corrections.md)).

- "Change key" under the results header opens `src/ui/KeyEditor.tsx`: a tonic and a mode (major, minor, or the detected mode if it is modal) for each key segment, labelled by start time when there are several; tonics are spelled as a key on them is written (Bb major, F# minor). Apply records one `setKey` edit per changed segment in the same undoable list as the chord edits, so "Undo last change" covers both; Reset to detected puts back every key the listener set. Escape closes it.
- `correctKey` in `src/core/correction.ts` sets the segment with full confidence, `userSet`, and no rival, so the warning and the tentative wording go away. The header shows "set by you" in green beside the key. Numerals, cadences and explanations are recounted in the new key; two equal neighbouring keys read as no change of key.
- `suggestKey` offers a key from the listener's own corrections: in a key segment the listener has not set, when at least two chords they corrected are diatonic in a neighbouring key (relative, a fifth either way, parallel) and fewer are in the current one, a line under the header says so ("Your corrected chords fit C major better than G major.") with a "Use C major" button. Ties between neighbours go to the one more of the segment's chords fit.

## Explanations

`src/core/explain.ts` turns an analysis into short plain-language explanations, without a language model or network ([ADR 0015](adr/0015-rule-based-explanations.md)). `explain(analysis)` returns a list, each with a kind, a title, two or three sentences and every place it applies (`at`: start, end, the index of the first chord, and whether that place is tentative).

- **Kinds.** `key` (the home key; a mode is described by the note that sets it apart), `modulation` (a change of key and how the keys relate, from `keyRelation`: parallel, relative, dominant, subdominant, a half or whole step up or down, or distant), `mode` (a chord from a modal key's own scale, which the major/minor numerals would call borrowed), `borrowed` (with the colour of the common ones, such as the iv's falling sixth or the Picardy third), `secondary` (the chord it points at and its leading tone), `chromatic` (its notes outside the key; bII as the Neapolitan) and `cadence` (authentic, plagal, deceptive, half, each with what it does for a listener).
- **Grouping and order.** The same numeral in the same key, or the same cadence, is one explanation with all its places. Keys come first, then the rest by first appearance.
- **Tentative.** A place is tentative when its key or one of its chords is low confidence (below 0.25). An explanation whose every place is tentative ends with a sentence saying so.
- **Panel.** `src/ui/ExplanationPanel.tsx` lists them under the timeline, with a coloured edge by kind (matching the numeral colours and cadence marks), faded text and a dashed edge when tentative. The title is a button that seeks the timeline to the first place and highlights the chords it covers (`data-linked`); later places are listed as time buttons, up to eight. `src/App.tsx` computes the explanations from the corrected analysis, so they follow a correction, and drives the timeline through a `ChordTimelineHandle` ref (`show(start, chordIndex)`: seek and scroll the chord into view).

## Confidence

Each chord and key segment carries a `confidence` from 0 to 1, from how clearly the detector's own score picked it over the runner-up ([ADR 0013](adr/0013-confidence-from-score-margins.md)). It does not change any result.

- **Chord**: in each beat, the chosen label's template score minus the best other label's, averaged over the chord's beats by length, divided by 0.12 and clamped. "N" on quiet beats scores how far below the silence threshold they are, so a fading tail is unsure.
- **Key**: the chosen key's score lead over its best neighbour (relative, a fifth either way, parallel) in the chord-aware step, divided by 0.5 and clamped; profile fit alone for a segment without chords. Merged segments average by length. The neighbour that scored next best is kept as the segment's `rival` (the longer part's when segments merge); `rivalKeyNote` in `src/core/explain.ts` names it with its relation. On GuitarSet, where the key is wrong the rival is the true key 45% of the time (56% where the key is marked low).
- `src/ui/confidence.ts` maps confidence to levels (low below 0.25, medium below 0.5, high; the thresholds live in `src/core/confidence.ts`) and words.

On GuitarSet, chords marked low are right 55.5% of the time and chords marked 75–100% 88.3%; keys 60.1% and 90.3%. Pop loops that are all-diatonic in the relative minor get a low key confidence even when the key is right. A diminished triad that reads clearly as a dominant seventh still gets a high one: a margin cannot flag a confident mistake.

## Key detection

1. Sum the chromagram over an 8 s window around each 1 s step.
2. Correlate each window with the 24 rotated Krumhansl–Kessler key profiles (12 major, 12 minor).
3. Choose the key sequence by Viterbi: total correlation minus a cost of 4 for each change of key, so a passing secondary dominant does not register as a modulation but a lasting one does.
4. For each resulting segment, keep the tonic and set major or minor by which third above it (3 or 4 semitones) carries more energy.
5. Once chords are detected, re-decide each segment between its key, the relative key, the keys a fifth above and below, and the parallel key. The score is 0.5 × profile correlation, plus the share of chord time that is diatonic, plus the share on the tonic triad, plus 0.1 if the last chord is the tonic. Neighbouring segments that end up in the same key merge ([ADR 0008](adr/0008-chord-aware-key.md)).

Temperley's corpus profiles were measured as an alternative and lost: 74% exact against 86%, mostly by naming the parent major scale for modal music. Results barely change for windows of 6–16 s and switch costs of 2–4. The third test (step 4) took exact accuracy from 85.9% to 92.2% by fixing D dorian, with no piece getting worse. The detector reports only major and minor; modes come later from the chords.

On the synthetic set, steps 1–4 score 92.2% exact; step 5 takes this to 99.2% exact and 99.6% close (MIREX 0.992). It fixes the secondary-dominant piece in C, which read as G major. The remaining misses are modulations that switch a few seconds late. A 4-minute 44.1 kHz song takes under a second in Node. These are clean synthetic recordings, so real music will score lower.

## Tempo and beats

1. Autocorrelate the onset envelope over lags from 40 to 240 BPM. Score each lag by its autocorrelation, plus the autocorrelation at half the lag (weight 1) and at twice the lag (weight 0.5), so a beat with periodic eighth notes and half bars beats a dotted or triplet period. Weight the score by a log-normal prior centred on 130 BPM with a width of 0.75 octaves, and refine the peak by parabolic interpolation ([ADR 0009](adr/0009-metrical-tempo-comb.md)).
2. Place beats by dynamic programming (Ellis 2007): each frame scores its onset strength plus the best score one beat earlier, penalised by how far that gap strays from the tempo's period; backtracking gives the beats. Beats before the first clear onset or after the last are dropped.
3. Fit the final tempo as the slope of a straight line through beat number against beat time.

On the synthetic set, tempo is within 4% on all 12 pieces with an audible beat, and beat F-measure is 99.9%. Without the half- and double-lag terms, a 76 BPM ballad of steady eighth notes read at 152, and moving the prior alone broke other pieces. Analysis of a 4-minute 44.1 kHz song (key, tempo and beats) takes about 1.7 s in Node.

## Chord detection

1. Cut the audio into segments at the beats, extended to the start and end of the file with the median beat period; without beats, fixed 0.5 s segments.
2. Average the chromagram frames in each segment and compare the result by cosine similarity with 24 major and minor labels. Each label takes the best of its triad template and its seventh-chord variants: major seventh (weight 0.5) and minor seventh (0.75) over a major triad, minor seventh (0.5) over a minor one ([ADR 0010](adr/0010-seventh-chord-templates.md)). A segment below 5% of the loud segments' energy is "N", no chord.
3. Choose the label sequence by Viterbi: total similarity minus a cost of 0.15 per change, then merge equal neighbours.

The detector reports major and minor triads only. On the synthetic set it scores MajMin 98.2% and root 96.4%. The misses are fractions of a beat at chord changes and at the edges of the music, plus the leading-tone chords of the G minor piece: vii°7 and ii° match the dominant-seventh variant of D and F, a fifth or third away. Fixed 0.5 s segments instead of beats score 93.4%. A higher switch cost holds chords past their changes (81.8% at 1). The clean synthetic chords leave smoothing nothing to fix, so its value was set on real recordings. Analysis of a 4-minute 44.1 kHz song (key, chords, tempo and beats) takes about 1.6 s in Node.

## Section detection

`findSections` finds the form from the same beat-synchronous chroma as chord detection, after Serrà et al.'s structure features ([ADR 0018](adr/0018-section-detection.md)):

1. Self-similarity of the beats' unit chroma, averaged along the diagonals over 8 beats centred on each entry, so a repeated passage stands out as a stripe.
2. Recurrence: beats that are each other's nearest neighbours (each keeps its 3% most similar beats).
3. Structure features: each beat's recurrences as a row over lags, blurred over 2 beats. A beat is described by where its music comes back, which changes at each section edge, including between a section and its own repeat.
4. Boundaries where checkerboard novelty (16 beats a side) on the structure features reaches 0.1, at least 16 beats apart and from the ends, each moved by up to 2 beats to the strongest nearby chord change.
5. Labels by repetition: a section takes the label of the earlier section whose beats it recurs with most, when at least 45% of them do; otherwise a new letter. Labels run "A", "B"… in order of first appearance.

On the three synthetic form pieces it scores boundary F 41.3% at ±0.5 s and 95.2% at ±3 s, and pairwise label F 91.8%. Boundaries land within a bar or two; where neighbouring sections share their edge chords, a beat or two late. A strict ABAB whose A does not repeat inside itself reads as one passage played twice. It adds about 0.1 s to a 4-minute song.

## Roman numerals and cadences

1. Read each chord in the detected key that holds its midpoint. Numerals are relative to that major or minor key: F in G mixolydian (read as G major) is "bVII". In minor, the major V counts as diatonic. Chromatic roots are flats in major (bIII, bVI, bVII, #IV) and sharps in minor (#III, #VI, bII).
2. Give each chord a function: diatonic; secondary, for a major chord outside the key that moves down a fifth to a diatonic chord other than the tonic ("V/vi"); borrowed, for a chord diatonic in the parallel key (iv or bVII in major, IV or I in minor); otherwise chromatic.
3. Find cadences in consecutive chords in the same key with no gap, repeats of a chord joined, read against phrase ends: the ends of the detected sections ([ADR 0019](adr/0019-phrase-aware-cadences.md)). The phrase-final chord is the one ending nearest a phrase end (within 1.5 s; at a V–I change near the end, the I). A phrase-final V is a half cadence. Authentic V–I counts anywhere in a phrase. Plagal IV–I or iv–I and deceptive V–vi (V–VI in minor) count anywhere except inside a short loop (a cycle of 2 to 4 chords played at least twice), where they count only when they end a phrase, so an I–V–vi–IV loop reports no deceptive cadence on each pass. A pair whose first chord ends a phrase is no cadence: the phrase has already closed.

Numerals score 99.1% on the synthetic set; the loss is almost all key error (the modulations change key a few seconds late). Cadences score F 70.5% on the synthetic set and 46.1% on GuitarSet. The remaining synthetic misses come mostly from section boundaries a whole chord off, which moves the phrase-final chord.

## Test set

`npm run testset` renders 19 pieces into `testset/` (git-ignored, about 35 MB, 14 s): for each piece a mono 16-bit WAV at 22 050 Hz and a JSON file with the exact answers.

- **Pieces** (`src/testset/pieces.ts`): cadences in major and minor, secondary dominants, pop loops (including a borrowed iv and chords every half bar), dorian, mixolydian and phrygian vamps, a pivot-chord modulation and a whole-step lift, and three pieces with a form: verse and chorus, AABA, and intro–verse–chorus–bridge. 76–132 BPM, 4/4 and 3/4, 24–86 s each.
- **Format**: a piece lists sections, each a key and a line of Roman numerals with optional lengths in beats (`"I vi ii:2 V7:2"`, default one bar), and optionally a form label ("verse", "chorus"); sections with the same label are the same music.
- **Ground truth** (`score.ts`): key segments, chords with start and end times, Harte label and the numeral as written, every beat and downbeat, tempo and metre. Pieces of held chords without drums are marked as having no audible beat (their only onsets are chord changes once a bar), and tempo and beats are not scored on them: 15 of the 19 pieces are. Pieces whose sections carry labels also get `sections` (start, end, label), one per labelled section. The music starts after 0.5 s of silence and ends with a 1.5 s tail.
- **Arrangement** (`arrange.ts`): the bass plays the root in C2–B2; upper voices take the close-position inversion nearest the previous chord, in G3 upward. Textures are held chords, chords struck on every beat, or eighth-note arpeggios accented as a player would (downbeat, then beats, then off-beats); some pieces add kick, snare and hi-hat. No note starts outside its chord, and only the 80 ms release rings into the next one.
- **Synth** (`synth.ts`): each note is ten slightly inharmonic, decaying harmonics; drums are shaped noise and a pitch-swept sine. Output is deterministic and peak-normalised.
- **WAV** (`wav.ts`): writes 16-bit PCM; reads 16-bit PCM and 32-bit float, so the harness can load the set and other WAV files.

Limits: every chord is in root position, played by one timbre, perfectly in time and in tune. The set measures whether detection works in principle; real recordings test whether it survives real mixes.

## Evaluation

`npm run eval` scores `analyze()` on the rendered test set (run `npm run testset` first) and prints one row per piece, a summary per style, an overall line and the speed. `-- --analyzer oracle` scores a copy of the ground truth, which must come out at 100% and so checks the harness; `-- --analyzer constant` (always C major, a C chord, 120 BPM) is the floor a detector has to beat. `-- --json <file>` also writes the full report.

The metrics follow MIREX conventions so scores compare with published results:

- **Key**: scored second by second over the music, so a modulation counts in proportion to its length. Modes are read as major or minor (lydian and mixolydian as major, the rest as minor). Reported as the share of time in exactly the right key, the share that is "close" (right key, a fifth either way, or the relative key), and the MIREX weighted score: exact 1, a fifth above 0.5, relative 0.3, parallel 0.2.
- **Chords**: weighted chord symbol recall on the major/minor vocabulary ("MajMin"). Sevenths count as their triad; silence before and after the music is "N" and must be labelled as no chord; diminished, augmented and suspended reference chords are left out. Also reported: root accuracy over the whole file. Totals are weighted by duration.
- **Roman numerals**: share of time where the estimated numeral matches the true chords named by the same rules in the true keys, so key and chord errors both count. A unit test checks that the rules give the numerals the test set writes.
- **Cadences**: matched by type within ±0.25 s, precision and recall pooled over the set. The reference applies the cadence rules to the true chords and the true phrase ends: for the test set, the end of each pass through each written run of chords (`GroundTruth.phrases`); for recordings without them, the annotated sections, else the whole recording as one phrase.
- **Tempo**: right if within 4% of the reference (the go/no-go threshold); double, half, triple and third tempo are reported separately as octave errors.
- **Beats**: F-measure with a ±70 ms window, each reference beat matched at most once.
- **Sections**: on pieces annotated with a form, boundary F-measure at ±0.5 s and ±3 s over the boundaries between sections (the start and end of the music are not counted), and pairwise label F-measure on 0.1 s frames, which asks whether two moments share a label in both the reference and the estimate, so "A/B" matches "verse/chorus".
- **Speed**: analysis time per minute of audio, projected to a 4-minute song.
- **Confidence**: when the estimates carry confidence, the share of chord time (MajMin) and key time (exact) that is right in each confidence bin (0–25%, 25–50%, 50–75%, 75–100%), pooled over the set, with each bin's share of the time.

Baseline on the synthetic set (constant analyzer, 19 pieces): key exact 20.5%, MajMin 12.5%, numerals 21.0%, cadence F 0%, tempo 20.0%. Current core: key exact 99.5%, MajMin 98.3%, numerals 99.1%, cadence F 70.5% over 58 cadences (the pair-only rules scored 49.1% on the same reference), tempo within 4% 100%, beat F 99.9%; sections on the three form pieces: boundary F 41.3% at ±0.5 s and 95.2% at ±3 s, pairwise label F 91.8%. The three form pieces added for sections score like the rest (MajMin 98.6%, every cadence found); the 16 earlier pieces score exactly as before.

## Real recordings

`npm run eval -- --set realset/guitarset` scores the 180 accompaniment takes of GuitarSet: solo acoustic guitar, 91 minutes, five styles, with labels made by people (see [data sources](data-sources.md)). Run `npm run import:guitarset` once after unzipping it. Chords are scored against the lead sheet the player was given.

Current core on it: key exact 77.5%, close 90.3% (58.2% and 88.1% before the chord-aware step); MajMin 72.8% (rock and singer-songwriter about 86%, bossa nova 68.7%, jazz 60.3%, funk 55.8%); root 77.6%; numerals 63.2%; cadence F 46.1% (44.6% with the pair-only rules); tempo within 4% on 79.4% (62.2% before the metrical comb), with most remaining misses at three halves of the tempo on slow triplet-feel songs or at half tempo on fast jazz; beat F 62.5%; 1.7 s per 4-minute song. GuitarSet has no form annotations, so sections are not scored on it. Key, chords and speed meet the gate here. Tempo is right on steady duple grooves (bossa nova 100%, funk and rock 92%) and weak on triplet-feel songs (53%). [ADR 0007](adr/0007-first-real-recordings-guitarset.md) breaks the errors down.

`npm run eval -- --set realset/fma` scores five full-band mixes from the Free Music Archive (indie rock, Americana, jazz-soul, funk, chiptune; 19 minutes). Their labels are written by ear in `labels/fma/<track>.json`: key changes and chord changes as start times with Harte chord labels, a BPM, and optionally tapped beats. Each key or chord lasts until the next one starts. Tracks without a key and chords yet are skipped; tempo is scored only with a BPM, and beats only with tapped beats. `labels/fma/tracks.json` lists each track's page, file and licence. The labels are still to be written, so there are no accuracy scores on this set yet. Analysis takes 1.6–1.8 s per 4 minutes of these mixes. [ADR 0011](adr/0011-m0-gate-verdict.md) records the gate verdict that follows from both sets.

## Testing

- Unit tests (`*.test.ts` next to the code) cover `src/core`, the upload rules in `src/ui/files.ts`, the header wording (key, tempo, key suggestion) in `src/ui/summary.ts`, the timeline layout in `src/ui/timeline.ts`, the sample URL in `src/ui/sample.ts` and the chord and key correction state in `src/ui/corrections.ts`.
- `e2e/smoke.spec.ts` builds the app, serves it with `vite preview` and checks it loads in Chromium. A second test presses "Try a sample" and checks the whole path on the real recording: the credit link is shown, the header reads Bb major at 116–117 BPM, the timeline opens on Bb with I beneath, a cadence explanation highlights its chords, and the sample is the only file fetched from outside the build, from the app's own origin.
- `e2e/upload.spec.ts` renders a synthetic test-set piece (I–V–vi–IV in G major, 112 BPM) to WAV in Node (`e2e/clip.ts`). Given to the file picker, it must start an analysis worker and show a results header with the file name, G major, 112 BPM and the analysis time, and every request the page and its workers make must be a GET, without a body, to the app's own origin for the page or its build output; after the page has loaded, the only request is the worker's script (the player reads the file from a local `blob:` URL). Another test checks the chord timeline: its blocks include G, D, Em and C with I, V, vi and IV beneath, a plagal cadence is flagged where a detected section ends on the I and no deceptive one inside the loop, the player's source is a `blob:` URL, and clicking a chord highlights it and moves the playhead to its start. A correction test walks the chord list with the arrow keys, selects an Em (vi) after a D (V) with Enter, changes it to G from the keyboard and checks that its numeral becomes I, it is marked as set by you with full confidence, an authentic cadence appears and focus stays on Apply; then Undo, No chord, Reset to detected and Escape. An explanations test checks the panel names the key and the plagal cadence and no deceptive one (tentative, since the key is marked low), that the cadence's title seeks to its IV and highlights both chords, that a later time moves there, and that correcting an Em after a D to G adds an authentic V–I explanation. A held-chord test corrects that Em to D and checks the block reads as held, with one V. A key test sets E minor from "Change key" (Em becomes i, the key reads "set by you", the key explanation follows), undoes it, then corrects D to F and Em to Am and accepts the offered C major. A key-strip test renders the C major to G major pivot modulation: the strip shows C major and G major marked "dominant", clicking G major presses it, marks and scrolls to the "Key change to G major" explanation and seeks past the change, and the home key's explanation title presses the C major band; the I–V–vi–IV clip, in one key, has no strip. Further tests drop the clip on the page, drop a text file (refused in plain words) and pick a damaged WAV (a plain decode error).
