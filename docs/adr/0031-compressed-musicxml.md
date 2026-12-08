# 31. Compressed MusicXML (.mxl)

- Status: accepted
- Date: 2026-12-07

## Context

MuseScore, Dorico and Finale save MusicXML compressed by default: a `.mxl` file is a zip archive holding the score, a `META-INF/container.xml` manifest that names it, and sometimes extra files (parts, a PDF, images). [ADR 0021](0021-musicxml-import.md) read only uncompressed MusicXML and turned `.mxl` away with a message asking for an uncompressed export. It left `.mxl` for later, because unzipping needs DEFLATE, and the platform's `DecompressionStream` is asynchronous while the score readers in `src/core` are synchronous.

`src/core` must still run in Node (tests, evaluation) and in the analysis worker, and the app makes no runtime requests.

## Decision

- **The platform inflates, and we read the zip ourselves.** `DecompressionStream('deflate-raw')` inflates in Chrome 103+, Safari 16.4+, Firefox 113+ and Node 24, so tests and the evaluation run the same code as the app. `src/core/zip.ts` reads the archive: it finds the end-of-central-directory record, reads entries from the central directory (so sizes are right when a local header leaves them to a data descriptor), and unpacks stored (method 0) and deflated (method 8) entries, checking size and CRC-32. Zip64 records are read too: Info-ZIP and other streaming writers emit them even for a tiny archive written from a pipe. Encrypted entries, other methods, split archives and damaged data throw a `ZipError` whose message is a plain sentence. Where `DecompressionStream` is missing, the message asks for uncompressed MusicXML.
  - Rejected: `fflate` (MIT and good, but a dependency for one function the platform already has) and an inflater of our own (a few hundred lines of risk for no gain).
- **The score is found as the format says.** `readMxl` in `src/core/mxl.ts` reads `META-INF/container.xml` and takes its first `<rootfile full-path>`, which the format makes the main score. When the container is missing or broken, or names a file that isn't there, it falls back to the archive's only `.musicxml` or `.xml` file outside `META-INF/`. No score, or several and none named, is an error that says so.
- **An async reader on top of the sync ones.** `readScoreFile(bytes, format)` is the worker's one entry for score files. For `musicxml` it looks at the bytes: a zip signature goes to `readMxl`, anything else to `readMusicXml`. `readMidi` and `readMusicXml` keep their synchronous signatures, so their callers and tests did not change. The worker awaits it, and its failures still end as an `input` error that the page shows as "song.mxl couldn't be read as a MusicXML file. …" with the reason.
- **`.mxl` is MusicXML at intake.** `scoreFormat` in `src/ui/files.ts` returns `musicxml` for `.mxl` and `application/vnd.recordare.musicxml`, and the file picker offers `.mxl`. The browser's MIME type is not trusted to say which form a file is: the bytes decide.
- **A cap on what a small file can unpack to.** An entry is read only if it declares at most 50 MB, and inflating stops once the output passes 50 MB whatever the header claims, so a zip bomb fails with a plain "too large" message instead of exhausting memory. A score is far below this.
- **Test archives are made in the tests.** `src/testset/zip.ts` writes zip files (stored, or deflated through `CompressionStream`; optionally with data descriptors, zip64 records, or forged flags and sizes for the refusal tests), so no binary fixtures are committed. Because our reader and writer could share a mistake that their round-trip tests miss, the reader was cross-checked against archives from Info-ZIP (`zip -r`, `zip -0`, and a piped `zip -`), and `unzip -t` accepts the writer's plain and zip64 archives.

## Measured

`npm run eval -- --analyzer mxl` zips each synthetic piece's MusicXML score as notation programs do (stored `mimetype` first, then the container and the deflated score) and reads it back through `readMxl`. It scores exactly as `--analyzer musicxml` on every piece and every metric; only the timing differs. On the 23 synthetic pieces: key exact 98.3%, MajMin 99.9%, numerals 98.2%, cadence F 68.5%, beat F 99.3%, downbeat F 100%, meter 100%. Unzipping adds a few milliseconds per piece.

The unit tests cover the reader (stored, deflated, data-descriptor and zip64 entries, UTF-8 names, a trailing comment, each refusal, and the size cap on both a declared and a lying size) and the score lookup (a nested container path, no container, a broken container, a container naming a missing file, two candidates and no container, an archive holding MIDI or nothing). A browser test uploads the I–V–vi–IV piece as an `.mxl` and checks the key, tempo, chords and playback, and checks that a damaged and a password-protected `.mxl` each get a plain message.

## Consequences

- `.mxl` files open like `.musicxml` ones, with no new dependency and nothing sent anywhere.
- Browsers older than the versions above can't unzip: they get a message asking for uncompressed MusicXML.
- So far the tests use only archives we wrote and archives from Info-ZIP. `.mxl` files saved by MuseScore, Dorico or Finale have not been tried yet.
- Repeats, voltas and D.C./D.S. are still read once, as written, as for uncompressed MusicXML (ADR 0021). (Since [ADR 0032](0032-musicxml-repeats.md) both are laid out in played order.)
