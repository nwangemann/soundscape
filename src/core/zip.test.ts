import { describe, expect, it } from 'vitest';
import { writeZip } from '../testset/zip.ts';
import { crc32, isZip, readEntry, zipEntries, ZipError, type ZipEntry } from './zip.ts';

const SCORE = '<?xml version="1.0"?><score-partwise version="4.0"></score-partwise>'.repeat(40);
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const entry = (entries: readonly ZipEntry[], name: string) => {
  const found = entries.find((e) => e.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('isZip', () => {
  it('knows the local header and the empty archive', async () => {
    expect(isZip(await writeZip([{ name: 'a', data: 'x' }]))).toBe(true);
    expect(isZip(await writeZip([]))).toBe(true);
    expect(isZip(new TextEncoder().encode('<?xml'))).toBe(false);
  });
});

describe('zipEntries and readEntry', () => {
  it('reads stored and deflated entries', async () => {
    const zip = await writeZip([
      { name: 'mimetype', data: 'application/vnd.recordare.musicxml', method: 'store' },
      { name: 'score.musicxml', data: SCORE },
    ]);
    const entries = zipEntries(zip);
    expect(entries.map((e) => [e.name, e.method])).toEqual([
      ['mimetype', 0],
      ['score.musicxml', 8],
    ]);
    const score = entry(entries, 'score.musicxml');
    expect(score.compressedSize).toBeLessThan(score.size);
    expect(text(await readEntry(zip, entry(entries, 'mimetype')))).toBe(
      'application/vnd.recordare.musicxml',
    );
    expect(text(await readEntry(zip, score))).toBe(SCORE);
  });

  it('takes sizes from the directory when a data descriptor holds them', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE, descriptor: true }]);
    const [only] = zipEntries(zip);
    expect(only?.size).toBe(SCORE.length);
    expect(text(await readEntry(zip, only as ZipEntry))).toBe(SCORE);
  });

  it('reads UTF-8 names, nested paths and a comment after the end record', async () => {
    const zip = await writeZip(
      [
        { name: 'META-INF/container.xml', data: '<container/>' },
        { name: 'Scores/Für Elise.musicxml', data: SCORE },
      ],
      { comment: 'Saved by a notation program' },
    );
    expect(zipEntries(zip).map((e) => e.name)).toEqual([
      'META-INF/container.xml',
      'Scores/Für Elise.musicxml',
    ]);
  });

  it('reads zip64 records, as streaming writers leave them', async () => {
    const zip = await writeZip(
      [
        { name: 'META-INF/container.xml', data: '<container/>', descriptor: true },
        { name: 'score.musicxml', data: SCORE, descriptor: true },
      ],
      { zip64: true, comment: 'streamed' },
    );
    const entries = zipEntries(zip);
    expect(entries.map((e) => [e.name, e.size])).toEqual([
      ['META-INF/container.xml', 12],
      ['score.musicxml', SCORE.length],
    ]);
    expect(entries[1]?.offset).toBeGreaterThan(0);
    expect(text(await readEntry(zip, entry(entries, 'score.musicxml')))).toBe(SCORE);
  });

  it('reads an empty archive as no entries', async () => {
    expect(zipEntries(await writeZip([]))).toEqual([]);
  });
});

/** Expects `read` to throw a ZipError whose message matches. */
const refuses = async (read: () => Promise<unknown> | unknown, message: RegExp) => {
  const error = await (async () => {
    try {
      await read();
    } catch (thrown) {
      return thrown;
    }
    return undefined;
  })();
  expect(error).toBeInstanceOf(ZipError);
  expect((error as Error).message).toMatch(message);
};

describe('refusals', () => {
  it('refuses a password-protected entry', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE, encrypted: true }]);
    await refuses(() => readEntry(zip, zipEntries(zip)[0] as ZipEntry), /password/);
  });

  it('refuses an unknown compression method', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE, methodNumber: 12 }]);
    await refuses(() => readEntry(zip, zipEntries(zip)[0] as ZipEntry), /method .* \(12\)/);
  });

  it('refuses a split archive', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE }]);
    const split = zip.slice();
    new DataView(split.buffer).setUint16(zip.byteLength - 22 + 4, 1, true);
    await refuses(() => zipEntries(split), /split/);
  });

  it('refuses a truncated archive and one with no end record', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE }]);
    await refuses(() => zipEntries(zip.subarray(0, zip.byteLength - 30)), /damaged/);
    await refuses(
      () => zipEntries(new TextEncoder().encode('PK\u0003\u0004 not really')),
      /damaged/,
    );
  });

  it('refuses deflated data that is damaged', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE }]);
    const [only] = zipEntries(zip);
    const broken = zip.slice();
    const start = (only?.offset ?? 0) + 30 + 'score.xml'.length;
    broken.fill(0xff, start, start + 12);
    await refuses(() => readEntry(broken, only as ZipEntry), /damaged/);
  });

  it('refuses an entry whose CRC does not match', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE, method: 'store' }]);
    const [only] = zipEntries(zip);
    await refuses(() => readEntry(zip, { ...(only as ZipEntry), crc32: 1 }), /damaged/);
  });

  it('refuses an entry that declares more than the limit', async () => {
    const zip = await writeZip([{ name: 'score.xml', data: SCORE, declaredSize: 60e6 }]);
    await refuses(() => readEntry(zip, zipEntries(zip)[0] as ZipEntry), /50 MB/);
  });

  it('stops inflating past the limit whatever the header declares', async () => {
    // 2 MB of zeros deflate to a few kB; the header claims 100 bytes.
    const bomb = await writeZip([
      { name: 'score.xml', data: new Uint8Array(2e6), declaredSize: 100 },
    ]);
    const [only] = zipEntries(bomb);
    expect(only?.compressedSize).toBeLessThan(10_000);
    await refuses(() => readEntry(bomb, only as ZipEntry, { limit: 1e6 }), /50 MB/);
  });
});
