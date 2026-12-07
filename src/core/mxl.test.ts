import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { midiFromArrangement } from '../testset/midi';
import { musicXmlFromArrangement } from '../testset/musicxml';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import { writeZip, type ZipFile } from '../testset/zip';
import { readMxl, readScoreFile, rootEntry } from './mxl';
import { readMusicXml } from './musicxml';
import { zipEntries, ZipError, type ZipEntry } from './zip';

const piece = PIECES.find((p) => p.id === 'cp-01-c-major-cadences');
if (!piece) throw new Error('missing piece');
const arrangement = arrange(piece, expandPiece(piece));
const XML = musicXmlFromArrangement(arrangement, piece.bpm, piece.beatsPerBar);
const MIDI = midiFromArrangement(arrangement, piece.bpm, 0, piece.beatsPerBar);

const container = (...paths: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><container><rootfiles>${paths
    .map((p) => `<rootfile full-path="${p}" media-type="application/vnd.recordare.musicxml+xml"/>`)
    .join('')}</rootfiles></container>`;

/** An .mxl as notation programs write it: mimetype stored first, then the container, then files. */
const mxl = (files: readonly ZipFile[], containerText?: string) =>
  writeZip([
    { name: 'mimetype', data: 'application/vnd.recordare.musicxml', method: 'store' },
    ...(containerText === undefined
      ? []
      : [{ name: 'META-INF/container.xml', data: containerText }]),
    ...files,
  ]);

const names = (...paths: string[]): ZipEntry[] =>
  paths.map((name) => ({
    name,
    method: 8,
    flags: 0,
    crc32: 0,
    compressedSize: 0,
    size: 0,
    offset: 0,
  }));

/** The error `read` rejects with. */
async function failure(read: () => Promise<unknown>): Promise<unknown> {
  try {
    await read();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('readMxl', () => {
  it('reads the score the container names, as readMusicXml reads it uncompressed', async () => {
    const bytes = await mxl(
      [
        { name: 'Scores/cadences.musicxml', data: XML },
        { name: 'Scores/cadences.pdf', data: 'not a score' },
      ],
      container('Scores/cadences.musicxml', 'Scores/cadences.pdf'),
    );
    expect(await readMxl(bytes)).toEqual(readMusicXml(XML));
  });

  it('reads the only score when there is no container', async () => {
    const bytes = await mxl([{ name: 'cadences.xml', data: XML, descriptor: true }]);
    expect((await readMxl(bytes)).notes).toHaveLength(arrangement.notes.length);
  });

  it('falls back to the only score when the container is broken', async () => {
    const bytes = await mxl([{ name: 'cadences.xml', data: XML }], '<container><rootfiles>');
    expect((await readMxl(bytes)).beatsPerBar).toBe(piece.beatsPerBar);
  });

  it('says what is missing from an archive without a readable score', async () => {
    const empty = await mxl([{ name: 'readme.txt', data: 'hello' }], container('score.xml'));
    expect(await failure(() => readMxl(empty))).toMatchObject({
      name: 'RangeError',
      message: "The archive's container names score.xml, which isn't in the archive.",
    });
    const midi = await mxl([{ name: 'song.xml', data: MIDI }]);
    expect(await failure(() => readMxl(midi))).toBeInstanceOf(Error);
  });

  it('passes on why an archive cannot be unpacked', async () => {
    const locked = await mxl([{ name: 'score.xml', data: XML, encrypted: true }]);
    const error = await failure(() => readMxl(locked));
    expect(error).toBeInstanceOf(ZipError);
    expect((error as Error).message).toMatch(/password/);
  });
});

describe('rootEntry', () => {
  it('takes the first rootfile, without a leading ./', () => {
    const entries = names('a.musicxml', 'b.musicxml');
    expect(rootEntry(entries, container('./b.musicxml', 'a.musicxml')).name).toBe('b.musicxml');
  });

  it('ignores META-INF and folders when looking for the only score', () => {
    const entries = names('META-INF/', 'META-INF/container.xml', 'Scores/', 'Scores/Song.MusicXML');
    expect(rootEntry(entries).name).toBe('Scores/Song.MusicXML');
  });

  it('refuses to guess between several scores', () => {
    expect(() => rootEntry(names('one.xml', 'two.musicxml'))).toThrow(
      "The archive holds several scores (one.xml, two.musicxml) and doesn't say which is the main one.",
    );
    expect(() => rootEntry(names('readme.txt'))).toThrow('The archive holds no MusicXML score.');
  });
});

describe('readScoreFile', () => {
  it('reads MIDI, plain MusicXML and compressed MusicXML', async () => {
    const plain = new TextEncoder().encode(XML);
    const zipped = await mxl([{ name: 'score.musicxml', data: XML }], container('score.musicxml'));
    expect((await readScoreFile(MIDI, 'midi')).notes.length).toBeGreaterThan(0);
    expect(await readScoreFile(plain, 'musicxml')).toEqual(readMusicXml(plain));
    // By its signature, whatever the file was called.
    expect(await readScoreFile(zipped.buffer as ArrayBuffer, 'musicxml')).toEqual(
      readMusicXml(XML),
    );
    expect(zipEntries(zipped).map((e) => e.name)).toContain('score.musicxml');
  });
});
