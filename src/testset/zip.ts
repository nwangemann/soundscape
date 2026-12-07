// Writes zip archives for tests and the evaluation: compressed MusicXML (.mxl) without binary
// fixtures. Deflates with the platform's `CompressionStream('deflate-raw')`. See ADR 0031.
import { crc32 } from '../core/zip.ts';

export interface ZipFile {
  /** Path inside the archive. */
  readonly name: string;
  readonly data: Uint8Array | string;
  /** Deflated by default. */
  readonly method?: 'store' | 'deflate';
  /** Leave sizes and CRC out of the local header, in a data descriptor after the data. */
  readonly descriptor?: boolean;
  /** Mark the entry encrypted (bit 0) without encrypting it, to test the refusal. */
  readonly encrypted?: boolean;
  /** Declare this uncompressed size instead of the real one, to test the size checks. */
  readonly declaredSize?: number;
  /** Write this method number instead, to test the refusal of unknown methods. */
  readonly methodNumber?: number;
}

export interface ZipOptions {
  /** Archive comment, after the end record. */
  readonly comment?: string;
  /**
   * Write zip64 records, as streaming writers do even for small archives: sizes and offsets in
   * each entry's zip64 extra field, and a zip64 end record and locator before the end record.
   */
  readonly zip64?: boolean;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Little-endian fields into a byte array. */
function fields(...parts: readonly [bytes: 2 | 4, value: number][]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, [bytes]) => n + bytes, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [bytes, value] of parts) {
    if (bytes === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += bytes;
  }
  return out;
}

function uint64(value: number): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(value), true);
  return out;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

/** A zip archive holding `files`, in order, with UTF-8 names. */
export async function writeZip(
  files: readonly ZipFile[],
  { comment = '', zip64 = false }: ZipOptions = {},
): Promise<Uint8Array> {
  const text = new TextEncoder();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const raw = typeof file.data === 'string' ? text.encode(file.data) : file.data;
    const name = text.encode(file.name);
    const stored = file.method === 'store';
    const data = stored ? raw : await deflate(raw);
    const method = file.methodNumber ?? (stored ? 0 : 8);
    const crc = crc32(raw);
    const size = file.declaredSize ?? raw.byteLength;
    const flags = (1 << 11) | (file.encrypted ? 1 : 0) | (file.descriptor ? 1 << 3 : 0);
    const inHeader = (value: number) => (file.descriptor ? 0 : value);
    const header = fields(
      [4, 0x04034b50],
      [2, 20],
      [2, flags],
      [2, method],
      [2, 0],
      [2, 0x21],
      [4, inHeader(crc)],
      [4, inHeader(data.byteLength)],
      [4, inHeader(size)],
      [2, name.byteLength],
      [2, 0],
    );
    const trailer = file.descriptor
      ? fields([4, 0x08074b50], [4, crc], [4, data.byteLength], [4, size])
      : new Uint8Array();
    local.push(header, name, data, trailer);
    const wide = (value: number) => (zip64 ? 0xffffffff : value);
    const extra = zip64
      ? concat([fields([2, 1], [2, 24]), uint64(size), uint64(data.byteLength), uint64(offset)])
      : new Uint8Array();
    central.push(
      fields(
        [4, 0x02014b50],
        [2, 20],
        [2, 20],
        [2, flags],
        [2, method],
        [2, 0],
        [2, 0x21],
        [4, crc],
        [4, wide(data.byteLength)],
        [4, wide(size)],
        [2, name.byteLength],
        [2, extra.byteLength],
        [2, 0],
        [2, 0],
        [2, 0],
        [4, 0],
        [4, wide(offset)],
      ),
      name,
      extra,
    );
    offset += header.byteLength + name.byteLength + data.byteLength + trailer.byteLength;
  }
  const directory = concat(central);
  const note = text.encode(comment);
  const records = zip64
    ? [
        concat([
          fields([4, 0x06064b50]),
          uint64(44),
          fields([2, 45], [2, 45], [4, 0], [4, 0]),
          uint64(files.length),
          uint64(files.length),
          uint64(directory.byteLength),
          uint64(offset),
        ]),
        concat([fields([4, 0x07064b50], [4, 0]), uint64(offset + directory.byteLength), fields([4, 1])]),
      ]
    : [];
  const end = fields(
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, zip64 ? 0xffff : files.length],
    [2, zip64 ? 0xffff : files.length],
    [4, zip64 ? 0xffffffff : directory.byteLength],
    [4, zip64 ? 0xffffffff : offset],
    [2, note.byteLength],
  );
  return concat([...local, directory, ...records, end, note]);
}
