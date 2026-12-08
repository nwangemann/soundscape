# 21. MusicXML import

- Status: accepted
- Date: 2026-12-01

## Context

MusicXML is how notation programs (MuseScore, Finale, Sibelius, Dorico) exchange scores. Like MIDI ([ADR 0020](0020-midi-import.md)) it states the notes exactly, and it also carries the time signature, written pitch with transposition, ties and voices. Accepting it lets someone analyse a score they wrote or engraved without exporting audio. Two forms exist: uncompressed `.musicxml` (plain XML) and compressed `.mxl` (a zip archive holding the XML and a manifest).

`src/core` must run in Node (tests, evaluation) and in the analysis Web Worker. The browser's `DOMParser` exists on the main thread only, not in workers, and Node has none.

## Decision

- **Our own XML reader.** `src/core/xml.ts` parses well-formed XML into a plain element tree (name, attributes, child elements, text): about 150 lines. It decodes the five predefined entities and numeric references, keeps CDATA, and skips the prolog, comments, processing instructions and the DOCTYPE. MusicXML's DOCTYPE names an external DTD; it is never fetched. Namespaces are not resolved, which MusicXML does not need. Small MIT XML parsers exist, but MusicXML needs only elements, attributes and text, so a dependency would add licence and supply-chain review for little code saved. Malformed XML throws.
- **Reading the score.** `readMusicXml` in `src/core/musicxml.ts` reads `score-partwise` and `score-timewise` into the same `Score` as MIDI (moved, with `noteChromagram`, to `src/core/notes.ts`):
  - Positions come from `<divisions>`, note `<duration>`, `<chord/>`, `<backup>` and `<forward>`, in quarter notes snapped to a fine grid so voices that meet after a backup start together. A measure lasts as long as its longest part reaches (a pickup is short); an empty one lasts as its time signature says.
  - Pitches are sounding pitches: `<transpose>` (chromatic steps and octave change) is applied, so a B♭ clarinet part reads in concert pitch. Microtonal `<alter>` rounds to the nearest semitone.
  - Tied notes join into one. Grace notes, cue notes, rests and unpitched percussion are left out.
  - Tempo comes from `<sound tempo>` or, where a direction has none, a `<metronome>` mark (dotted beat units allowed); 120 BPM until the first.
  - Velocity is the note's `dynamics` attribute, or the part's last `<sound dynamics>`, as a percentage of MusicXML's forte (MIDI 90).
  - **Beats follow the time signature,** which MIDI import ignores: the note value in simple meters (a quarter in 3/4 and 4/4, a half in 2/2) and the dotted beat in compound ones (6/8, 9/8, 12/8).
  - Repeats, voltas, D.C. and D.S. are not expanded: the music is read once, as written. (Superseded by [ADR 0032](0032-musicxml-repeats.md): the music is now laid out in played order.)
- **Bytes.** UTF-8 by default, UTF-16 by its byte-order mark. A zip signature gets its own message ("Compressed MusicXML (.mxl) is not supported yet…").
- **In the app.** The upload accepts `.musicxml`, `.xml` (older programs export under it) and `application/vnd.recordare.musicxml+xml`. The worker's MIDI request became `analyze-score` with a `format` (`midi` or `musicxml`); both formats share the analysis and the synth playback. A `.mxl` file is refused before reading, with a plain message to export uncompressed MusicXML. A file that does not parse says so ("song.musicxml couldn't be read as a MusicXML file. …"). The file input's label now reads "Audio or score file".
- **`.mxl` later.** Reading it needs an unzip (DEFLATE). `DecompressionStream('deflate-raw')` exists in browsers and Node 24, which might avoid a dependency, but it is asynchronous while `src/core` readers are synchronous. Decide when someone asks for it. (Done in [ADR 0031](0031-compressed-musicxml.md): `.mxl` is now read, and the intake refusal above is gone.)

## Consequences

`npm run eval -- --analyzer musicxml` writes each synthetic piece as MusicXML in its meter (`src/testset/musicxml.ts`: notes across bar lines tied, voices joined with backup and forward, drums as an unpitched part), reads it back and analyses it. It scores exactly as the MIDI path: key exact 97.9% (close 99.8%), MajMin 99.9%, numerals 97.8%, cadence F 80.3%, beat F 99.3%; sections boundary F 52.8% at ±0.5 s, 91.7% at ±3 s, pairwise label F 93.7%. The synthetic set has only 3/4 and 4/4, so compound-meter beats are covered by unit tests only.

A score with repeats is analysed as written, so its form shows each repeated passage once. Expanding repeats is a later improvement (done in [ADR 0032](0032-musicxml-repeats.md)). Playback is the same synth sketch as for MIDI.
