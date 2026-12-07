// Reading zip archives, for compressed MusicXML (.mxl). See ADR 0031. The directory is read
// here; deflated data is inflated by the platform's `DecompressionStream('deflate-raw')`, which
// browsers, their workers and Node 24 all provide.

/** An archive entry, as the central directory describes it. */
export interface ZipEntry {
  /** Path inside the archive, `/`-separated. */
  readonly name: string;
  /** 0 stored, 8 deflated; anything else is refused when read. */
  readonly method: number;
  /** General purpose flags; bit 0 means encrypted. */
  readonly flags: number;
  readonly crc32: number;
  readonly compressedSize: number;
  /** Uncompressed size, as declared. */
  readonly size: number;
  /** Offset of the entry's local header. */
  readonly offset: number;
}

/** A zip that cannot be read; the message is a plain sentence for the listener. */
export class ZipError extends Error {
  override name = 'ZipError';
}

/** The most an entry may unpack to, in bytes: far above any score, far below a zip bomb. */
export const MAX_ENTRY_BYTES = 50 * 1024 * 1024;

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_DIRECTORY = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_END = 0x06064b50;
const END_LENGTH = 22;
const MAX_COMMENT = 0xffff;
const ENCRYPTED = 1;

const DAMAGED = 'The archive is damaged or incomplete.';
const TOO_LARGE = 'The archive unpacks to more than 50 MB, which is too large for a score.';

/** Zip files start with "PK\3\4" (an empty archive with "PK\5\6"). */
export function isZip(bytes: Uint8Array): boolean {
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6))
  );
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

/** The CRC-32 a zip stores for each entry. */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The end-of-central-directory record's offset: searched backwards past a comment. */
function findEnd(view: DataView): number {
  const last = view.byteLength - END_LENGTH;
  const first = Math.max(0, last - MAX_COMMENT);
  for (let at = last; at >= first; at--) {
    if (view.getUint32(at, true) === END_OF_DIRECTORY) return at;
  }
  throw new ZipError(DAMAGED);
}

/** A 64-bit field as a number; past what a number holds exactly, the archive is not ours to read. */
function uint64(view: DataView, at: number): number {
  const value = view.getBigUint64(at, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ZipError(DAMAGED);
  return Number(value);
}

/** Where the central directory is and how many entries it holds. */
interface Directory {
  readonly count: number;
  readonly size: number;
  readonly offset: number;
  /** Where the directory must end: the zip64 end record or the end record. */
  readonly limit: number;
}

/**
 * The directory from the end record, or from the zip64 end record when a locator sits just before
 * it. Streaming writers use zip64 records even for small archives.
 */
function directoryOf(view: DataView, end: number): Directory {
  let disk = view.getUint16(end + 4, true);
  let directoryDisk = view.getUint16(end + 6, true);
  let directory: Directory = {
    count: view.getUint16(end + 10, true),
    size: view.getUint32(end + 12, true),
    offset: view.getUint32(end + 16, true),
    limit: end,
  };
  const locator = end - 20;
  if (locator >= 0 && view.getUint32(locator, true) === ZIP64_LOCATOR) {
    const record = uint64(view, locator + 8);
    if (record + 56 > locator || view.getUint32(record, true) !== ZIP64_END) {
      throw new ZipError(DAMAGED);
    }
    disk = view.getUint32(record + 16, true);
    directoryDisk = view.getUint32(record + 20, true);
    directory = {
      count: uint64(view, record + 32),
      size: uint64(view, record + 40),
      offset: uint64(view, record + 48),
      limit: record,
    };
  }
  if (disk !== 0 || directoryDisk !== 0) {
    throw new ZipError('The archive is split across several files, which can’t be read.');
  }
  if (directory.offset + directory.size > directory.limit) throw new ZipError(DAMAGED);
  return directory;
}

/** Sizes and offset that overflow 32 bits, from an entry's zip64 extra field (id 1). */
function zip64Fields(
  view: DataView,
  extra: number,
  length: number,
  wanted: { size: boolean; compressedSize: boolean; offset: boolean },
) {
  for (let at = extra; at + 4 <= extra + length;) {
    const id = view.getUint16(at, true);
    const fieldLength = view.getUint16(at + 2, true);
    if (id === 1) {
      let next = at + 4;
      const take = (want: boolean) => {
        if (!want) return undefined;
        if (next + 8 > at + 4 + fieldLength) throw new ZipError(DAMAGED);
        const value = uint64(view, next);
        next += 8;
        return value;
      };
      // In this order, each present only when its 32-bit field is full.
      const size = take(wanted.size);
      const compressedSize = take(wanted.compressedSize);
      const offset = take(wanted.offset);
      return { size, compressedSize, offset };
    }
    at += 4 + fieldLength;
  }
  throw new ZipError(DAMAGED);
}

const FULL = 0xffffffff;

/**
 * The entries of a zip archive, from its central directory (so the sizes are right even when the
 * local headers leave them to a data descriptor), zip64 included. Throws a `ZipError` for
 * anything that is not a whole, single-volume archive.
 */
export function zipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < END_LENGTH) throw new ZipError(DAMAGED);
  const directory = directoryOf(view, findEnd(view));
  const names = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];
  let at = directory.offset;
  for (let i = 0; i < directory.count; i++) {
    if (at + 46 > directory.limit || view.getUint32(at, true) !== CENTRAL_HEADER) {
      throw new ZipError(DAMAGED);
    }
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const extra = at + 46 + nameLength;
    if (extra + extraLength + commentLength > directory.limit) throw new ZipError(DAMAGED);
    let compressedSize = view.getUint32(at + 20, true);
    let size = view.getUint32(at + 24, true);
    let offset = view.getUint32(at + 42, true);
    if (size === FULL || compressedSize === FULL || offset === FULL) {
      const wide = zip64Fields(view, extra, extraLength, {
        size: size === FULL,
        compressedSize: compressedSize === FULL,
        offset: offset === FULL,
      });
      size = wide.size ?? size;
      compressedSize = wide.compressedSize ?? compressedSize;
      offset = wide.offset ?? offset;
    }
    // Names are read as UTF-8: without flag bit 11 they are code page 437, the same for ASCII.
    entries.push({
      name: names.decode(bytes.subarray(at + 46, extra)),
      method: view.getUint16(at + 10, true),
      flags: view.getUint16(at + 8, true),
      crc32: view.getUint32(at + 16, true),
      compressedSize,
      size,
      offset,
    });
    at = extra + extraLength + commentLength;
  }
  return entries;
}

/** The entry's compressed bytes, found through its local header. */
function entryData(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.offset;
  if (at + 30 > bytes.byteLength || view.getUint32(at, true) !== LOCAL_HEADER) {
    throw new ZipError(DAMAGED);
  }
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const stop = start + entry.compressedSize;
  if (stop > bytes.byteLength) throw new ZipError(DAMAGED);
  return bytes.subarray(start, stop);
}

/** Inflate raw DEFLATE data, giving up once the output passes `limit` bytes. */
async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new ZipError(
      'This browser can’t unzip files. Export the score as uncompressed MusicXML (.musicxml) instead.',
    );
  }
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new ZipError(TOO_LARGE);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ZipError) throw error;
    throw new ZipError(DAMAGED);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

export interface ReadEntryOptions {
  /** The most the entry may unpack to; `MAX_ENTRY_BYTES` by default. */
  readonly limit?: number;
}

/**
 * An entry's contents, unpacked and checked against its size and CRC-32. Refuses encrypted
 * entries, methods other than stored and deflated, and anything that declares or unpacks to more
 * than the limit, with a `ZipError`.
 */
export async function readEntry(
  bytes: Uint8Array,
  entry: ZipEntry,
  { limit = MAX_ENTRY_BYTES }: ReadEntryOptions = {},
): Promise<Uint8Array> {
  if (entry.flags & ENCRYPTED) {
    throw new ZipError(
      'The archive is password-protected, which can’t be read. Save it again without a password.',
    );
  }
  if (entry.method !== 0 && entry.method !== 8) {
    throw new ZipError(
      `The archive is compressed with a method that can’t be read (${entry.method}). Save it again with standard zip compression.`,
    );
  }
  if (entry.size > limit) throw new ZipError(TOO_LARGE);
  const data = entryData(bytes, entry);
  const out = entry.method === 0 ? data.slice() : await inflate(data, limit);
  if (out.byteLength !== entry.size || crc32(out) !== entry.crc32) throw new ZipError(DAMAGED);
  return out;
}
