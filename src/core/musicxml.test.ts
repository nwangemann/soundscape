import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { musicXmlFromArrangement } from '../testset/musicxml';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import { writeZip } from '../testset/zip';
import { readMusicXml } from './musicxml';
import { readScoreFile } from './mxl';
import { beatQuarters } from './notes';

const score = (body: string, root = 'score-partwise') =>
  `<?xml version="1.0" encoding="UTF-8"?><${root} version="4.0"><part-list><score-part id="P1"/></part-list>${body}</${root}>`;
const pitch = (step: string, octave: number, alter = 0) =>
  `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
const measure = (n: number, body: string) => `<measure number="${n}">${body}</measure>`;
const rounded = (values: readonly number[]) => values.map((v) => Number(v.toFixed(3)));

describe('readMusicXml', () => {
  it('reads chords, voices with backup, rests, ties and tempo into sounding notes', () => {
    const xml = score(`<part id="P1">
      <measure number="1">
        <attributes><divisions>2</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>
        <sound tempo="60"/>
        <note>${pitch('C', 4)}<duration>2</duration></note>
        <note><chord/>${pitch('E', 4)}<duration>2</duration></note>
        <note><grace/>${pitch('D', 4)}</note>
        <note><rest/><duration>1</duration></note>
        <note>${pitch('F', 4, 1)}<duration>1</duration><tie type="start"/></note>
        <backup><duration>4</duration></backup>
        <note>${pitch('C', 3)}<duration>4</duration></note>
      </measure>
      <measure number="2">
        <note>${pitch('F', 4, 1)}<duration>2</duration><tie type="stop"/></note>
        <note><rest/><duration>2</duration></note>
      </measure>
    </part>`);
    const { notes, beats, duration, compound } = readMusicXml(new TextEncoder().encode(xml));
    expect(compound).toBe(false);
    expect(notes.map((n) => [n.pitch, n.start, n.end])).toEqual([
      [48, 0, 2],
      [60, 0, 1],
      [64, 0, 1],
      [66, 1.5, 3],
    ]);
    expect(beats).toEqual([0, 1, 2, 3, 4]);
    expect(duration).toBe(4);
  });

  it('applies transposition, changes of tempo and the dotted beat of compound meters', () => {
    const xml = score(`<part id="P1">
      <measure number="1">
        <attributes><divisions>1</divisions><time><beats>6</beats><beat-type>8</beat-type></time>
          <transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>
        <direction><direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>40</per-minute></metronome></direction-type></direction>
        <note>${pitch('D', 4)}<duration>3</duration></note>
      </measure>
      <measure number="2">
        <direction><sound tempo="120"/></direction>
        <note>${pitch('D', 4)}<duration>3</duration></note>
      </measure>
    </part>`);
    const { notes, beats, downbeats, beatsPerBar, compound } = readMusicXml(xml);
    expect(compound).toBe(true);
    // Bb clarinet: written D4 sounds C4. A dotted quarter at 40 is a quarter at 60.
    expect(notes.map((n) => n.pitch)).toEqual([60, 60]);
    expect(rounded(notes.map((n) => n.start))).toEqual([0, 3]);
    expect(rounded(beats)).toEqual([0, 1.5, 3, 3.75, 4.5]);
    expect(rounded(downbeats ?? [])).toEqual([0, 3]);
    expect(beatsPerBar).toBe(2);
  });

  it('reads timewise scores and an empty pickup-free measure from its time signature', () => {
    const xml = score(
      `<measure number="1"><part id="P1"><attributes><divisions>1</divisions></attributes>
        <note>${pitch('A', 4)}<duration>4</duration></note></part></measure>
       <measure number="2"><part id="P1"/></measure>
       <measure number="3"><part id="P1"><note>${pitch('B', 4, -1)}<duration>1</duration></note></part></measure>`,
      'score-timewise',
    );
    const { notes, beats } = readMusicXml(xml);
    expect(notes.map((n) => [n.pitch, n.start])).toEqual([
      [69, 0],
      [70, 4],
    ]);
    expect(beats.length).toBe(10);
  });

  it('takes measure starts as downbeats, but not an opening pickup', () => {
    const xml = score(`<part id="P1">
      ${measure(0, `<attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes><note>${pitch('C', 4)}<duration>1</duration></note>`)}
      ${measure(1, `<note>${pitch('D', 4)}<duration>3</duration></note>`)}
      ${measure(2, `<note>${pitch('E', 4)}<duration>3</duration></note>`)}
    </part>`);
    const { beats, downbeats, beatsPerBar } = readMusicXml(xml);
    expect(rounded(beats)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(rounded(downbeats ?? [])).toEqual([0.5, 2]);
    expect(beatsPerBar).toBe(3);
  });

  it('refuses compressed files, other XML, broken XML and scores without pitched notes', () => {
    expect(() => readMusicXml(new Uint8Array([0x50, 0x4b, 3, 4, 0]))).toThrow('.mxl');
    expect(() => readMusicXml('<html></html>')).toThrow('Not a MusicXML score');
    expect(() => readMusicXml('<score-partwise>')).toThrow(RangeError);
    expect(() =>
      readMusicXml(
        score('<part id="P1"><measure><note><rest/><duration>4</duration></note></measure></part>'),
      ),
    ).toThrow('no pitched notes');
  });

  it('reads UTF-16 files by their byte-order mark', () => {
    const xml = score(
      `<part id="P1"><measure><note>${pitch('G', 4)}<duration>1</duration></note></measure></part>`,
    );
    const bytes = new Uint8Array(2 + xml.length * 2);
    bytes.set([0xff, 0xfe]);
    for (let i = 0; i < xml.length; i++) bytes[2 + 2 * i] = xml.charCodeAt(i);
    expect(readMusicXml(bytes).notes[0]?.pitch).toBe(67);
  });

  it('reads back a test piece as written, ties joined and drums left out', () => {
    const piece = PIECES.find((p) => p.id === 'cp-01-c-major-cadences');
    if (!piece) throw new Error('missing piece');
    const truth = expandPiece(piece);
    const arrangement = arrange(piece, truth);
    const read = readMusicXml(musicXmlFromArrangement(arrangement, piece.bpm, piece.beatsPerBar));
    expect(read.notes.length).toBe(arrangement.notes.length);
    const first = arrangement.notes.toSorted((a, b) => a.start - b.start || a.midi - b.midi)[0];
    expect(read.notes[0]?.pitch).toBe(first?.midi);
    expect(read.notes[0]?.velocity).toBeCloseTo(first?.velocity ?? 0, 2);
    expect(read.beats[1]).toBeCloseTo(60 / piece.bpm, 6);
    expect(read.beatsPerBar).toBe(piece.beatsPerBar);
    expect(read.downbeats?.[1]).toBeCloseTo((60 / piece.bpm) * piece.beatsPerBar, 6);
  });

  it('reads every test piece written with repeats exactly as written out', () => {
    let folded = 0;
    for (const piece of PIECES) {
      const arrangement = arrange(piece, expandPiece(piece));
      const plain = musicXmlFromArrangement(arrangement, piece.bpm, piece.beatsPerBar);
      const repeats = musicXmlFromArrangement(arrangement, piece.bpm, piece.beatsPerBar, 0, {
        repeats: true,
      });
      if (repeats.includes('direction="backward"')) folded++;
      expect(repeats.length, piece.id).toBeLessThanOrEqual(plain.length);
      expect(readMusicXml(repeats), piece.id).toEqual(readMusicXml(plain));
    }
    expect(folded).toBeGreaterThan(0);
  });

  it('folds a passage that comes back into repeats, and one with a new last bar into endings', () => {
    const piece = PIECES.find((p) => p.id === 'cp-01-c-major-cadences');
    if (!piece) throw new Error('missing piece');
    const arrangement = arrange(piece, expandPiece(piece));
    const bar = (60 / piece.bpm) * piece.beatsPerBar;
    // The first bar's notes, cut at the bar line so no tie spills into the next bar.
    const notes = arrangement.notes
      .filter((n) => n.start < bar)
      .map((n) => ({ ...n, duration: Math.min(n.duration, bar - n.start) }));
    // Bars A B A B (plain repeat), then C D C E (first and second endings).
    const shifted = (bars: readonly number[], midi = 0) =>
      bars.flatMap((at) =>
        notes.map((n) => ({ ...n, start: n.start + at * bar, midi: n.midi + midi })),
      );
    const xml = musicXmlFromArrangement(
      {
        ...arrangement,
        notes: [
          ...shifted([0, 2]),
          ...shifted([1, 3], 2),
          ...shifted([4, 6], 4),
          ...shifted([5], 5),
          ...shifted([7], 6),
          ...shifted([8], 7),
        ],
        drums: [],
      },
      piece.bpm,
      piece.beatsPerBar,
      0,
      { repeats: true },
    );
    expect(xml.match(/<measure /g)).toHaveLength(6);
    expect(xml.match(/direction="backward"/g)).toHaveLength(2);
    expect(xml).toContain('<ending number="2" type="start"/>');
    expect(readMusicXml(xml).downbeats).toHaveLength(9);
  });
});

/** One quarter-note measure in 1/4 at 120 BPM (half a second), its note named by `step`. */
const bar = (n: number, step: string, before = '', after = '', octave = 4) =>
  measure(
    n,
    `${n === 1 ? '<attributes><divisions>1</divisions><time><beats>1</beats><beat-type>4</beat-type></time></attributes>' : ''}${before}<note>${pitch(step, octave)}<duration>1</duration></note>${after}`,
  );
const forward = '<barline location="left"><repeat direction="forward"/></barline>';
const backward = (attributes = '') =>
  `<barline location="right"><repeat direction="backward"${attributes}/></barline>`;
const ending = (number: string, type: string, location = type === 'start' ? 'left' : 'right') =>
  `<barline location="${location}"><ending number="${number}" type="${type}"/></barline>`;
const sound = (attributes: string) =>
  `<direction><direction-type><words>mark</words></direction-type><sound ${attributes}/></direction>`;
const STEP_NAMES = ['C', '', 'D', '', 'E', 'F', '', 'G', '', 'A', '', 'B'];
/** The played notes as step names (octave dropped), in order. */
const played = (xml: string) =>
  readMusicXml(xml)
    .notes.toSorted((a, b) => a.start - b.start || b.pitch - a.pitch)
    .map((n) => STEP_NAMES[n.pitch % 12])
    .join(' ');

describe('readMusicXml repeats and jumps', () => {
  it('plays a repeated section twice, with its beats and downbeats', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C')}${bar(2, 'D', forward)}${bar(3, 'E', '', backward())}${bar(4, 'F')}</part>`,
    );
    expect(played(xml)).toBe('C D E D E F');
    const { beats, downbeats, duration } = readMusicXml(xml);
    expect(beats).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
    expect(downbeats).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    expect(duration).toBe(3);
  });

  it('reads the play count of a repeat', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C', '', backward(' times="3"'))}${bar(2, 'D')}</part>`,
    );
    expect(played(xml)).toBe('C C C D');
  });

  it('plays first and second endings on their passes', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C', forward)}${bar(2, 'D', ending('1', 'start'), ending('1', 'stop') + backward())}${bar(3, 'E', ending('2', 'start'), ending('2', 'discontinue'))}${bar(4, 'F')}</part>`,
    );
    expect(played(xml)).toBe('C D C E F');
  });

  it('plays an ending of two measures on its pass', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C')}${bar(2, 'D', ending('1', 'start'))}${bar(3, 'E', '', ending('1', 'stop') + backward())}${bar(4, 'F', ending('2', 'start'), ending('2', 'stop'))}${bar(5, 'G')}</part>`,
    );
    expect(played(xml)).toBe('C D E C F G');
  });

  it('goes back to the start at D.C. and stops at Fine', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C')}${bar(2, 'D', '', sound('fine="yes"'))}${bar(3, 'E', '', sound('dacapo="yes"'))}</part>`,
    );
    expect(played(xml)).toBe('C D E C D');
  });

  it('follows D.S. al Coda marked in the top part only, in every part', () => {
    const top = [
      bar(1, 'C'),
      bar(2, 'D', sound('segno="segno"')),
      bar(3, 'E', '', sound('tocoda="coda"')),
      bar(4, 'F', '', sound('dalsegno="segno"')),
      bar(5, 'G', sound('coda="coda"')),
    ].join('');
    const bass = ['C', 'D', 'E', 'F', 'G'].map((step, i) => bar(i + 1, step, '', '', 2)).join('');
    const xml = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/><score-part id="P2"/></part-list><part id="P1">${top}</part><part id="P2">${bass}</part></score-partwise>`;
    const { notes } = readMusicXml(xml);
    const line = (octave: number) =>
      notes
        .filter((n) => Math.floor(n.pitch / 12) - 1 === octave)
        .map((n) => STEP_NAMES[n.pitch % 12])
        .join(' ');
    expect(line(4)).toBe('C D E F D E G');
    expect(line(2)).toBe('C D E F D E G');
  });

  it('joins a tie into a repeat once, and starts the note afresh on the repeat', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C', '', '').replace('</duration></note>', '</duration><tie type="start"/></note>')}${bar(2, 'C', forward, backward()).replace('</duration></note>', '</duration><tie type="stop"/></note>')}</part>`,
    );
    expect(readMusicXml(xml).notes.map((n) => [n.start, n.end])).toEqual([
      [0, 1],
      [1, 1.5],
    ]);
  });

  it('applies tempo marks again each time their measure is played', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C', '<sound tempo="60"/>')}${bar(2, 'D', '<sound tempo="120"/>', backward())}</part>`,
    );
    expect(readMusicXml(xml).beats).toEqual([0, 1, 1.5, 2.5, 3]);
  });

  it('keeps an opening pickup out of the downbeats when the repeat after it is played', () => {
    const xml = score(`<part id="P1">
      <measure number="0"><attributes><divisions>1</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>
        <note>${pitch('G', 3)}<duration>1</duration></note></measure>
      <measure number="1">${forward}<note>${pitch('C', 4)}<duration>2</duration></note></measure>
      <measure number="2"><note>${pitch('D', 4)}<duration>2</duration></note>${backward()}</measure>
      <measure number="3"><note>${pitch('E', 4)}<duration>2</duration></note></measure>
    </part>`);
    expect(played(xml)).toBe('G C D C D E');
    expect(readMusicXml(xml).downbeats).toEqual([0.5, 1.5, 2.5, 3.5, 4.5]);
  });

  it('reads free-text jumps without a sound as written', () => {
    const xml = score(
      `<part id="P1">${bar(1, 'C')}${bar(2, 'D', '', '<direction><direction-type><words>D.C.</words></direction-type></direction>')}</part>`,
    );
    expect(played(xml)).toBe('C D');
  });

  it('expands repeats in compressed MusicXML too', async () => {
    const xml = score(`<part id="P1">${bar(1, 'C', '', backward())}${bar(2, 'D')}</part>`);
    const bytes = await writeZip([{ name: 'score.musicxml', data: xml }]);
    expect(await readScoreFile(bytes, 'musicxml')).toEqual(readMusicXml(xml));
    expect(played(xml)).toBe('C C D');
  });
});

describe('beatQuarters', () => {
  it('counts dotted beats in compound meters and the note value otherwise', () => {
    expect(beatQuarters({ beats: 4, beatType: 4 })).toBe(1);
    expect(beatQuarters({ beats: 2, beatType: 2 })).toBe(2);
    expect(beatQuarters({ beats: 3, beatType: 8 })).toBe(0.5);
    expect(beatQuarters({ beats: 12, beatType: 8 })).toBe(1.5);
  });
});
