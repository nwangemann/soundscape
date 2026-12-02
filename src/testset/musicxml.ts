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
 * Split events at bar lines into tied segments and write them as measures, moving between them
 * with `<backup>` and `<forward>`, the way notation programs write several voices in one part.
 */
function partXml(
  id: string,
  events: readonly { start: number; end: number; sound: Sound; dynamics: number }[],
  bar: number,
  bars: number,
  header: string,
): string {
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
  const measures = byBar.map((segments, b) => {
    let cursor = 0;
    let xml = b === 0 ? header : '';
    for (const s of segments.toSorted((x, y) => x.start - y.start)) {
      if (s.start > cursor) xml += `<forward><duration>${s.start - cursor}</duration></forward>`;
      if (s.start < cursor) xml += `<backup><duration>${cursor - s.start}</duration></backup>`;
      const ties =
        (s.tieStop ? '<tie type="stop"/>' : '') + (s.tieStart ? '<tie type="start"/>' : '');
      xml += `<note dynamics="${s.dynamics}">${s.body}${ties}</note>`;
      cursor = s.end;
    }
    if (cursor < bar) xml += `<forward><duration>${bar - cursor}</duration></forward>`;
    return `<measure number="${b + 1}">${xml}</measure>`;
  });
  return `<part id="${id}">${measures.join('\n')}</part>`;
}

/**
 * Write an arrangement as an uncompressed MusicXML score at a steady `bpm` in `beatsPerBar`/4:
 * pitched notes in one part, drums as unpitched notes in a second, notes crossing a bar line tied.
 * Everything moves `offset` seconds earlier, as in `midiFromArrangement`.
 */
export function musicXmlFromArrangement(
  arrangement: Arrangement,
  bpm: number,
  beatsPerBar: number,
  offset = 0,
): string {
  const ticks = (seconds: number) =>
    Math.max(0, Math.round(((seconds - offset) * bpm * DIVISIONS) / 60));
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
  const bar = beatsPerBar * DIVISIONS;
  const last = Math.max(1, ...notes.map((n) => n.end), ...drums.map((d) => d.end));
  const bars = Math.ceil(last / bar);
  const header =
    `<attributes><divisions>${DIVISIONS}</divisions><time><beats>${beatsPerBar}</beats><beat-type>4</beat-type></time></attributes>` +
    `<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
  const parts = [partXml('P1', notes, bar, bars, header)];
  if (drums.length > 0) parts.push(partXml('P2', drums, bar, bars, header));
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
