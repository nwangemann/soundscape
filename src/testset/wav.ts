/** Encode mono samples (−1…1) as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);
  samples.forEach((s, i) => {
    const clamped = Math.max(-1, Math.min(1, s));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  });
  return bytes;
}

export interface DecodedWav {
  readonly sampleRate: number;
  /** One array per channel, samples in −1…1. */
  readonly channels: Float32Array[];
}

/** Decode a 16-bit PCM or 32-bit float WAV file; other chunks are skipped. */
export function decodeWav(bytes: Uint8Array): DecodedWav {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length < 12 || ascii(0) !== 'RIFF' || ascii(8) !== 'WAVE') {
    throw new RangeError('Not a WAV file');
  }
  let format: { code: number; channels: number; sampleRate: number; bits: number } | undefined;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = ascii(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = {
        code: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === 'data') {
      if (format === undefined) throw new RangeError('WAV data before format');
      return { sampleRate: format.sampleRate, channels: readSamples(view, body, size, format) };
    }
    offset = body + size + (size % 2);
  }
  throw new RangeError('WAV file has no data');
}

function readSamples(
  view: DataView,
  start: number,
  size: number,
  format: { code: number; channels: number; bits: number },
): Float32Array[] {
  const pcm16 = format.code === 1 && format.bits === 16;
  const float32 = format.code === 3 && format.bits === 32;
  if (!pcm16 && !float32) {
    throw new RangeError(`Unsupported WAV format ${format.code}/${format.bits}-bit`);
  }
  const width = format.bits / 8;
  const frames = Math.floor(size / (width * format.channels));
  const channels = Array.from({ length: format.channels }, () => new Float32Array(frames));
  for (let f = 0; f < frames; f++) {
    channels.forEach((channel, c) => {
      const at = start + (f * format.channels + c) * width;
      channel[f] = pcm16 ? view.getInt16(at, true) / 32768 : view.getFloat32(at, true);
    });
  }
  return channels;
}
