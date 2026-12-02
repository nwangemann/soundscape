# 20. MIDI import

- Status: accepted
- Date: 2026-12-01

## Context

Audio analysis guesses the notes from sound, so every result is only as good as chord and key detection on a mix. A MIDI file states its notes, its tempo map and its beats exactly. Accepting MIDI gives musicians who write or sequence music an exact analysis, and it shows what the theory layer (numerals, cadences, sections, explanations) does when the input is right. The plan named `@tonejs/midi` (MIT) as the parser.

## Decision

- **Parser.** `@tonejs/midi` 2.0.28 reads Standard MIDI Files into tracks of notes, in seconds, with the tempo map applied. It is MIT, as are its two dependencies (`midi-file`, `array-flatten`). It makes a network request only from `Midi.fromUrl`, which the app never calls. Its main entry is a CommonJS bundle: Node's ESM loader offers it only as `default`, while Vite gives the named export, so `src/core/midi.ts` takes whichever is present.
- **Score.** `readMidi` keeps pitched notes and drops channel 10 (General MIDI percussion). Its beats are quarter notes from tick 0, through the file's tempo map, to the end of the music. Time signatures are not read, so a 6/8 file's beat is the eighth-note pulse's quarter, not the dotted quarter. Bytes that do not parse, and a file with no pitched notes, throw.
- **Same pipeline.** `noteChromagram` turns the notes into the chromagram the audio path measures, on the same hop of about 85 ms, so chords, keys, harmony and sections run unchanged (`analyzeScore` in `src/core/analysis.ts` shares those steps with `analyze`). The beats and tempo are the file's, not tracked.
- **Modelled overtones.** Each note adds its first six harmonics at weight 1/h (octave, fifth, two octaves, major third, fifth) to the pitch classes they fall on. Key detection was tuned on recordings, whose notes carry these overtones. With fundamentals alone, D dorian read as G major and the pivot modulation to G was missed: key exact 90.0% on the synthetic set, against 97.1% with overtones. A decay envelope (notes fading after their attack, as recorded ones do) cost chords 4–12 points and helped no key. Doubling the bass changed nothing. Both were left out. The sweep ran in a scratch script.
- **In the app.** The upload accepts `.mid` and `.midi` files (or `audio/midi`). The bytes go to the worker, which reads the file, analyses it, and renders the notes with the test set's own additive synth to a 22 kHz WAV for the player. Playback, the playhead and click-to-seek then work as for audio, and nothing is fetched or uploaded. Drums are not played. Progress shows "Reading the MIDI file" and "Rendering the notes for playback". An unreadable file gets a plain message ("song.mid couldn't be read as a MIDI file. …").
- **Measured.** `npm run eval -- --analyzer midi` writes each synthetic piece's arrangement as a MIDI file starting on its first beat, reads it back, analyses it, and moves the result back by the 0.5 s lead-in to compare with the ground truth.

## Consequences

On the synthetic set through MIDI: key exact 97.9% (close 99.8%), MajMin 99.9%, root 99.9%, numerals 97.8%, cadence F 80.3%, tempo and beats from the file (beat F 99.3%). Sections score boundary F 52.8% at ±0.5 s, 91.7% at ±3 s and pairwise label F 93.7%. Analysis takes about 0.05 s per 4-minute piece, plus the playback render. The audio path is unchanged: key exact 99.5%, MajMin 98.3%.

The one key miss is the whole-step lift: its first section, an I–V–vi–IV loop in E major played twice, reads as C# minor, the relative minor with the same notes. The loop is genuinely ambiguous without the voicing and rhythm cues audio carries. The detected modulation into F# major then counts as a step from the wrong key.

The synth playback is a sketch of the notes, not the file's instruments. A General MIDI sound set would sound better but means a large bundled asset; that is a later decision. MusicXML (P2.7b) can reuse `analyzeScore`, since it also yields notes and beats.
