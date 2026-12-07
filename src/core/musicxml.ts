// MusicXML input: an uncompressed score (partwise or timewise) read into notes and beats (a
// `Score`, see notes.ts), so it is analysed exactly like a MIDI file. See ADR 0021.
import {
  beatQuarters,
  measureQuarters,
  mostCommon,
  type Score,
  type TimeSignature,
} from './notes.ts';
import { child, childText, parseXml, type XmlElement } from './xml.ts';

/** MusicXML's default forte is MIDI velocity 90; `dynamics` values are percentages of it. */
const FORTE_VELOCITY = 90 / 127;
const DEFAULT_BPM = 120;
const STEP_PITCH: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const EPSILON = 1e-6;

/**
 * Positions are kept in quarter notes; adding and subtracting fractions of a division drifts by
 * a rounding error, which would split notes that start together. Snap to a grid far finer than
 * any written rhythm.
 */
const snap = (quarters: number) => Math.round(quarters * 1e9) / 1e9;

/** A note in quarter notes from the start of its measure, before ties are joined. */
interface WrittenNote {
  readonly part: number;
  readonly measure: number;
  readonly offset: number;
  readonly length: number;
  readonly pitch: number;
  readonly velocity: number;
  readonly tieStart: boolean;
  readonly tieStop: boolean;
}

interface TempoMark {
  readonly measure: number;
  readonly offset: number;
  /** Quarter notes per minute. */
  readonly bpm: number;
}

/** Turn file bytes into text: UTF-16 by its byte-order mark, otherwise UTF-8. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

/** Zip files (compressed MusicXML, .mxl) start with "PK\3\4". */
function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
}

/** Each part's measures, in order, as the elements holding their notes and directions. */
function partMeasures(root: XmlElement): XmlElement[][] {
  if (root.name === 'score-partwise') {
    return root.children
      .filter((c) => c.name === 'part')
      .map((part) => part.children.filter((c) => c.name === 'measure'));
  }
  // score-timewise: measures hold parts. Group the parts by id, keeping measure order.
  const byId = new Map<string, XmlElement[]>();
  for (const measure of root.children.filter((c) => c.name === 'measure')) {
    for (const part of measure.children.filter((c) => c.name === 'part')) {
      const id = part.attributes.id ?? '';
      byId.set(id, [...(byId.get(id) ?? []), part]);
    }
  }
  return [...byId.values()];
}

/** A number from an element's text, or `undefined` when missing or not a finite number. */
function numberText(element: XmlElement | undefined, name: string): number | undefined {
  const text = element && childText(element, name);
  if (text === undefined || text === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

/** A `<time>`'s beats ("3+2" adds up) and beat type, or `undefined` for senza misura. */
function timeSignature(time: XmlElement): TimeSignature | undefined {
  const beatsText = childText(time, 'beats');
  const beatType = numberText(time, 'beat-type');
  if (beatsText === undefined || beatType === undefined || !(beatType > 0)) return undefined;
  const beats = beatsText.split('+').reduce((sum, part) => sum + Number(part), 0);
  return beats > 0 && Number.isFinite(beats) ? { beats, beatType } : undefined;
}

/** Quarter notes per minute from a `<metronome>` (beat unit, optional dots, per-minute). */
function metronomeBpm(metronome: XmlElement): number | undefined {
  const perMinute = numberText(metronome, 'per-minute');
  const unit = childText(metronome, 'beat-unit');
  const unitQuarters: Record<string, number> = {
    whole: 4,
    half: 2,
    quarter: 1,
    eighth: 0.5,
    '16th': 0.25,
  };
  const quarters = unit === undefined ? undefined : unitQuarters[unit];
  if (perMinute === undefined || quarters === undefined || !(perMinute > 0)) return undefined;
  const dots = metronome.children.filter((c) => c.name === 'beat-unit-dot').length;
  return perMinute * quarters * (2 - 0.5 ** dots);
}

/** Positive number from an attribute, or `undefined`. */
function attributeNumber(element: XmlElement | undefined, name: string): number | undefined {
  const value = Number(element?.attributes[name]);
  return element?.attributes[name] !== undefined && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/**
 * Read an uncompressed MusicXML file (`score-partwise` or `score-timewise`). Pitches are sounding
 * pitches (`<transpose>` applied); tied notes join; grace and cue notes, rests and unpitched
 * percussion are left out. Times come from `<divisions>`, `<backup>` and `<forward>`; tempo from
 * `<sound tempo>` or a `<metronome>` mark (120 BPM until one appears). Beats follow each
 * measure's time signature (the dotted beat in compound meters), from the first measure to the end
 * of the music. Each measure start is a downbeat, except an opening pickup measure; `beatsPerBar`
 * is the most common count of beats in a measure. Repeats are not expanded: the music is read once, as written. Throws a RangeError
 * when the file is not MusicXML (compressed `.mxl` included: see `readMxl`) or holds no pitched notes.
 */
export function readMusicXml(input: ArrayBuffer | Uint8Array | string): Score {
  let root: XmlElement;
  if (typeof input === 'string') root = parse(input);
  else {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (isZip(bytes)) {
      throw new RangeError(
        'This is compressed MusicXML (.mxl): read it with readMxl or readScoreFile, which unzip it first.',
      );
    }
    root = parse(decodeText(bytes));
  }
  if (root.name !== 'score-partwise' && root.name !== 'score-timewise') {
    throw new RangeError(`Not a MusicXML score: the root element is <${root.name}>.`);
  }

  const parts = partMeasures(root);
  const written: WrittenNote[] = [];
  const tempos: TempoMark[] = [];
  /** Longest content of each measure over all parts, in quarter notes. */
  const lengths: number[] = [];
  /** Time signatures by the measure they start in, from whichever part states them first. */
  const signatures = new Map<number, TimeSignature>();

  parts.forEach((measures, part) => {
    let divisions = 1;
    let transpose = 0;
    let velocity = FORTE_VELOCITY;
    measures.forEach((measure, m) => {
      let cursor = 0;
      let reached = 0;
      let chordStart = 0;
      const readSound = (sound: XmlElement | undefined) => {
        const bpm = attributeNumber(sound, 'tempo');
        if (bpm !== undefined) tempos.push({ measure: m, offset: cursor, bpm });
        const dynamics = attributeNumber(sound, 'dynamics');
        if (dynamics !== undefined) velocity = Math.min(1, (FORTE_VELOCITY * dynamics) / 100);
        return bpm !== undefined;
      };
      for (const item of measure.children) {
        switch (item.name) {
          case 'attributes': {
            const d = numberText(item, 'divisions');
            if (d !== undefined && d > 0) divisions = d;
            const time = child(item, 'time');
            const signature = time && timeSignature(time);
            if (signature && !signatures.has(m)) signatures.set(m, signature);
            const shift = child(item, 'transpose');
            if (shift) {
              transpose =
                (numberText(shift, 'chromatic') ?? 0) +
                12 * (numberText(shift, 'octave-change') ?? 0);
            }
            break;
          }
          case 'backup':
            cursor = snap(Math.max(0, cursor - (numberText(item, 'duration') ?? 0) / divisions));
            break;
          case 'forward':
            cursor = snap(cursor + (numberText(item, 'duration') ?? 0) / divisions);
            break;
          case 'sound':
            readSound(item);
            break;
          case 'direction': {
            if (readSound(child(item, 'sound'))) break;
            for (const type of item.children.filter((c) => c.name === 'direction-type')) {
              const metronome = child(type, 'metronome');
              const bpm = metronome && metronomeBpm(metronome);
              if (bpm !== undefined) tempos.push({ measure: m, offset: cursor, bpm });
            }
            break;
          }
          case 'note': {
            if (child(item, 'grace')) break;
            const length = (numberText(item, 'duration') ?? 0) / divisions;
            const start = child(item, 'chord') ? chordStart : cursor;
            if (!child(item, 'chord')) {
              chordStart = cursor;
              cursor = snap(cursor + length);
            }
            const pitch = child(item, 'pitch');
            const step = pitch && STEP_PITCH[childText(pitch, 'step')?.toUpperCase() ?? ''];
            const octave = pitch && numberText(pitch, 'octave');
            if (child(item, 'cue') || step === undefined || octave === undefined) break;
            const ties = item.children.filter((c) => c.name === 'tie');
            const noteDynamics = attributeNumber(item, 'dynamics');
            written.push({
              part,
              measure: m,
              offset: start,
              length,
              pitch:
                (octave + 1) * 12 + step + Math.round(numberText(pitch, 'alter') ?? 0) + transpose,
              velocity:
                noteDynamics === undefined
                  ? velocity
                  : Math.min(1, (FORTE_VELOCITY * noteDynamics) / 100),
              tieStart: ties.some((t) => t.attributes.type === 'start'),
              tieStop: ties.some((t) => t.attributes.type === 'stop'),
            });
            break;
          }
        }
        reached = Math.max(reached, cursor);
      }
      lengths[m] = Math.max(lengths[m] ?? 0, reached);
    });
  });

  // Measure starts, in quarter notes. An empty measure lasts as its time signature says.
  const starts: number[] = [];
  const meters: TimeSignature[] = [];
  let meter: TimeSignature = { beats: 4, beatType: 4 };
  let position = 0;
  lengths.forEach((length, m) => {
    meter = signatures.get(m) ?? meter;
    meters.push(meter);
    starts.push(position);
    position += length > EPSILON ? length : measureQuarters(meter);
  });
  const end = position;

  const seconds = tempoMap(
    tempos.map((t) => ({ at: (starts[t.measure] ?? 0) + t.offset, bpm: t.bpm })),
  );

  const notes = joinTies(written, starts)
    .map((n) => ({
      start: seconds(n.start),
      end: seconds(n.end),
      pitch: n.pitch,
      velocity: n.velocity,
    }))
    .filter((n) => n.end > n.start)
    .toSorted((a, b) => a.start - b.start || a.pitch - b.pitch);
  if (notes.length === 0) throw new RangeError('The MusicXML file has no pitched notes.');

  const beats: number[] = [];
  const downbeats: number[] = [];
  const perBar: number[] = [];
  starts.forEach((start, m) => {
    const measureEnd = starts[m + 1] ?? end;
    const signature = meters[m] ?? meter;
    const step = beatQuarters(signature);
    // An opening measure shorter than its signature is a pickup: its start is not a bar start.
    const pickup = m === 0 && (starts[1] ?? end) - start < measureQuarters(signature) - EPSILON;
    if (!pickup) downbeats.push(seconds(start));
    perBar.push(Math.round(measureQuarters(signature) / step));
    for (let q = start; q < measureEnd - EPSILON; q += step) beats.push(seconds(q));
  });
  beats.push(seconds(end));
  const duration = Math.max(seconds(end), ...notes.map((n) => n.end));
  const beatsPerBar = mostCommon(perBar);
  return { notes, beats, duration, downbeats, ...(beatsPerBar !== undefined && { beatsPerBar }) };
}

function parse(text: string): XmlElement {
  try {
    return parseXml(text);
  } catch (error) {
    throw new RangeError(
      `Not readable XML: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * Tied notes become one: a note marked `tie stop` extends the same part's note of that pitch
 * that ends where it starts. Times are returned in quarter notes from the start.
 */
function joinTies(
  written: readonly WrittenNote[],
  starts: readonly number[],
): { start: number; end: number; pitch: number; velocity: number }[] {
  const ordered = written
    .map((n) => ({ ...n, at: (starts[n.measure] ?? 0) + n.offset }))
    .toSorted((a, b) => a.part - b.part || a.at - b.at);
  const joined: { start: number; end: number; pitch: number; velocity: number }[] = [];
  const open = new Map<string, number>();
  for (const n of ordered) {
    const key = `${n.part}:${n.pitch}`;
    const previous = open.get(key);
    const held = previous === undefined ? undefined : joined[previous];
    let index: number;
    if (n.tieStop && previous !== undefined && held && Math.abs(held.end - n.at) < EPSILON) {
      held.end = n.at + n.length;
      index = previous;
    } else {
      index =
        joined.push({ start: n.at, end: n.at + n.length, pitch: n.pitch, velocity: n.velocity }) -
        1;
    }
    if (n.tieStart) open.set(key, index);
    else open.delete(key);
  }
  return joined;
}

/**
 * Seconds at a position in quarter notes, through tempo marks (quarter notes per minute, each
 * holding until the next); 120 BPM before the first.
 */
function tempoMap(marks: readonly { at: number; bpm: number }[]): (quarters: number) => number {
  const sorted = marks.toSorted((a, b) => a.at - b.at);
  const segments: { at: number; time: number; bpm: number }[] = [
    { at: 0, time: 0, bpm: DEFAULT_BPM },
  ];
  for (const mark of sorted) {
    const last = segments.at(-1);
    if (!last) break;
    const time = last.time + ((mark.at - last.at) * 60) / last.bpm;
    if (Math.abs(mark.at - last.at) < EPSILON)
      segments[segments.length - 1] = { ...last, bpm: mark.bpm };
    else segments.push({ at: mark.at, time, bpm: mark.bpm });
  }
  return (quarters) => {
    let segment = segments[0] ?? { at: 0, time: 0, bpm: DEFAULT_BPM };
    for (const s of segments) if (s.at <= quarters + EPSILON) segment = s;
    return segment.time + ((quarters - segment.at) * 60) / segment.bpm;
  };
}
