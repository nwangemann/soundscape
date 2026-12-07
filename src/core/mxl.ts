// Compressed MusicXML (.mxl): a zip archive whose META-INF/container.xml names the score inside.
// Unzips the score (zip.ts) and reads it as uncompressed MusicXML. See ADR 0031.
import { readMidi } from './midi.ts';
import { readMusicXml } from './musicxml.ts';
import type { Score } from './notes.ts';
import { child, parseXml } from './xml.ts';
import { isZip, readEntry, zipEntries, type ZipEntry } from './zip.ts';

/** The score formats a file is read as. */
export type ScoreFileFormat = 'midi' | 'musicxml';

const CONTAINER = 'META-INF/container.xml';
const SCORE_EXTENSION = /\.(musicxml|xml)$/i;

/** An archive path as the container writes it, without a leading `./` or `/`. */
const normalize = (path: string) => path.replace(/^(\.\/|\/)+/, '');

/** The `full-path` of the container's first rootfile, which the format makes the main score. */
function containerRoot(text: string): string | undefined {
  try {
    const rootfiles = child(parseXml(text), 'rootfiles');
    const first = rootfiles && child(rootfiles, 'rootfile');
    const path = first?.attributes['full-path']?.trim();
    return path ? normalize(path) : undefined;
  } catch {
    // A broken container is treated as a missing one.
    return undefined;
  }
}

/**
 * The entry holding the score: the one the container names, else the one MusicXML file outside
 * `META-INF/`. Throws a plain-sentence `RangeError` when there is none, or several and no
 * container saying which.
 */
export function rootEntry(entries: readonly ZipEntry[], containerText?: string): ZipEntry {
  const named = containerText === undefined ? undefined : containerRoot(containerText);
  const byName = named === undefined ? undefined : entries.find((e) => e.name === named);
  if (byName) return byName;
  const scores = entries.filter(
    (e) => SCORE_EXTENSION.test(e.name) && !e.name.startsWith('META-INF/') && !e.name.endsWith('/'),
  );
  const [only] = scores;
  if (only && scores.length === 1) return only;
  if (named !== undefined) {
    throw new RangeError(`The archive's container names ${named}, which isn't in the archive.`);
  }
  if (scores.length === 0) throw new RangeError('The archive holds no MusicXML score.');
  throw new RangeError(
    `The archive holds several scores (${scores.map((e) => e.name).join(', ')}) and doesn't say which is the main one.`,
  );
}

/**
 * Read a compressed MusicXML file (.mxl): find the score through `META-INF/container.xml` (or,
 * without one, the archive's only MusicXML file), unzip it and read it with `readMusicXml`.
 * Throws a `ZipError` for an archive that can't be unpacked and a `RangeError` for one without a
 * score, each with a plain sentence.
 */
export async function readMxl(bytes: Uint8Array): Promise<Score> {
  const entries = zipEntries(bytes);
  const container = entries.find((e) => e.name === CONTAINER);
  const containerText = container
    ? new TextDecoder('utf-8').decode(await readEntry(bytes, container))
    : undefined;
  return readMusicXml(await readEntry(bytes, rootEntry(entries, containerText)));
}

/**
 * Read a score file: a Standard MIDI File, or MusicXML, uncompressed or compressed (`.mxl`,
 * recognised by its zip signature whatever the file is called).
 */
export async function readScoreFile(
  input: ArrayBuffer | Uint8Array,
  format: ScoreFileFormat,
): Promise<Score> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (format === 'midi') return readMidi(bytes);
  return isZip(bytes) ? readMxl(bytes) : readMusicXml(bytes);
}
