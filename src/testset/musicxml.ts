import type { Arrangement } from './arrange.ts';

/** Ticks per quarter note in the written file. */
const DIVISIONS = 480;
const SPELLING: readonly (readonly [string, number])[] = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['D', 1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['G', 1],
  ['A', 0],
  ['A', 1],
  ['B', 0],
];

interface Segment {
  readonly start: number;
  readonly end: number;
  readonly body: string;
  readonly tieStop: boolean;
  readonly tieStart: boolean;
  readonly dynamics: number;
}

/** The `<note>` children before and after its ties: what it is (pitch or unpitched). */
type Sound = string;

function pitchXml(midi: number): Sound {
  const [step, alter] = SPELLING[((midi % 12) + 12) % 12] ?? ['C', 0];
  const octave = Math.floor(midi / 12) - 1;
  return `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
}

/**
 * Split events at bar lines into tied segments and write each bar's measure content, moving
 * between them with `<backup>` and `<forward>`, the way notation programs write several voices
 * in one part.
 */
function barContents(
  events: readonly { start: number; end: number; sound: Sound; dynamics: number }[],
  bar: number,
  bars: number,
): string[] {
  const byBar: Segment[][] = Array.from({ length: bars }, () => []);
  for (const e of events) {
    for (let at = e.start; at < e.end; ) {
      const b = Math.floor(at / bar);
      const end = Math.min(e.end, (b + 1) * bar);
      byBar[b]?.push({
        start: at - b * bar,
        end: end - b * bar,
        body: `${e.sound}<duration>${end - at}</duration>`,
        tieStop: at > e.start,
        tieStart: end < e.end,
        dynamics: e.dynamics,
      });
      at = end;
    }
  }
  return byBar.map((segments) => {
    let cursor = 0;
    let xml = '';
    for (const s of segments.toSorted((x, y) => x.start - y.start)) {
      if (s.start > cursor) xml += `<forward><duration>${s.start - cursor}</duration></forward>`;
      if (s.start < cursor) xml += `<backup><duration>${cursor - s.start}</duration></backup>`;
      const ties =
        (s.tieStop ? '<tie type="stop"/>' : '') + (s.tieStart ? '<tie type="start"/>' : '');
      xml += `<note dynamics="${s.dynamics}">${s.body}${ties}</note>`;
      cursor = s.end;
    }
    if (cursor < bar) xml += `<forward><duration>${bar - cursor}</duration></forward>`;
    return xml;
  });
}

/** A written measure: the bar it holds, and barlines before and after its content. */
interface WrittenBar {
  readonly bar: number;
  readonly left: string;
  readonly right: string;
}

const FORWARD = '<barline location="left"><repeat direction="forward"/></barline>';
const endingStart = (n: number) =>
  `<barline location="left"><ending number="${n}" type="start"/></barline>`;

/**
 * Fold a played run of bars into repeats, as a copyist would: where a span of at least two bars
 * comes straight back, it is written once between repeat barlines; where it comes back with only
 * its last bar changed, that bar becomes a first ending and the changed one a second ending.
 * Longest spans first. Reading the result in played order gives back every bar.
 */
function foldRepeats(same: (a: number, b: number) => boolean, bars: number): WrittenBar[] {
  const written: WrittenBar[] = [];
  let i = 0;
  while (i < bars) {
    let folded = false;
    for (let length = Math.floor((bars - i) / 2); length >= 2 && !folded; length--) {
      let prefix = 0;
      while (prefix < length && same(i + prefix, i + length + prefix)) prefix++;
      if (prefix < length - 1) continue;
      for (let k = 0; k < length; k++) {
        const lastOfSpan = k === length - 1;
        const volta = lastOfSpan && prefix === length - 1;
        written.push({
          bar: i + k,
          left: (k === 0 ? FORWARD : '') + (volta ? endingStart(1) : ''),
          right: lastOfSpan
            ? `<barline location="right">${volta ? '<ending number="1" type="stop"/>' : ''}<repeat direction="backward"/></barline>`
            : '',
        });
      }
      if (prefix === length - 1) {
        written.push({
          bar: i + 2 * length - 1,
          left: endingStart(2),
          right: '<barline location="right"><ending number="2" type="discontinue"/></barline>',
        });
      }
      i += 2 * length;
      folded = true;
    }
    if (!folded) {
      written.push({ bar: i, left: '', right: '' });
      i++;
    }
  }
  return written;
}

/**
 * Write an arrangement as an uncompressed MusicXML score at a steady `bpm` in `beatsPerBar`/4, or
 * with `subdivision: 3` in the compound meter of as many dotted beats (12/8 for four):
 * pitched notes in one part, drums as unpitched notes in a second, notes crossing a bar line tied.
 * Everything moves `offset` seconds earlier, as in `midiFromArrangement`. With `repeats`, bars
 * that come straight back are written once between repeat barlines, with first and second
 * endings where only the last bar changes (see `foldRepeats`).
 */
export function musicXmlFromArrangement(
  arrangement: Arrangement,
  bpm: number,
  beatsPerBar: number,
  offset = 0,
  options: { readonly repeats?: boolean; readonly subdivision?: 2 | 3 } = {},
): string {
  // Positions count quarter notes; a compound beat (12/8) is a dotted quarter, three eighths.
  const compound = options.subdivision === 3;
  const quarterBpm = compound ? bpm * 1.5 : bpm;
  const ticks = (seconds: number) =>
    Math.max(0, Math.round(((seconds - offset) * quarterBpm * DIVISIONS) / 60));
  const dynamics = (velocity: number) => Number(((velocity * 127 * 100) / 90).toFixed(2));
  const notes = arrangement.notes.map((n) => ({
    start: ticks(n.start),
    end: ticks(n.start + n.duration),
    sound: pitchXml(n.midi),
    dynamics: dynamics(n.velocity),
  }));
  const drums = arrangement.drums.map((d) => ({
    start: ticks(d.time),
    end: ticks(d.time) + DIVISIONS / 4,
    sound: '<unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched>',
    dynamics: dynamics(d.velocity),
  }));
  const bar = compound ? (beatsPerBar * 3 * DIVISIONS) / 2 : beatsPerBar * DIVISIONS;
  const last = Math.max(1, ...notes.map((n) => n.end), ...drums.map((d) => d.end));
  const bars = Math.ceil(last / bar);
  const header =
    `<attributes><divisions>${DIVISIONS}</divisions><time><beats>${compound ? beatsPerBar * 3 : beatsPerBar}</beats><beat-type>${compound ? 8 : 4}</beat-type></time></attributes>` +
    `<direction><direction-type><metronome><beat-unit>quarter</beat-unit>${compound ? '<beat-unit-dot/>' : ''}<per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${quarterBpm}"/></direction>`;
  const contents = [barContents(notes, bar, bars)];
  if (drums.length > 0) contents.push(barContents(drums, bar, bars));
  const written = options.repeats
    ? foldRepeats((a, b) => contents.every((c) => c[a] === c[b]), bars)
    : Array.from({ length: bars }, (_, b) => ({ bar: b, left: '', right: '' }));
  const parts = contents.map((content, i) => {
    const measures = written.map(
      (w, n) =>
        `<measure number="${n + 1}">${w.left}${n === 0 ? header : ''}${content[w.bar] ?? ''}${w.right}</measure>`,
    );
    return `<part id="P${i + 1}">${measures.join('\n')}</part>`;
  });
  const partList = parts
    .map((_, i) => `<score-part id="P${i + 1}"><part-name>${i ? 'Drums' : 'Keys'}</part-name></score-part>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0"><part-list>${partList}</part-list>
${parts.join('\n')}
</score-partwise>
`;
}
