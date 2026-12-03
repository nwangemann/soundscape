import { describe, expect, it } from 'vitest';
import { arrange } from '../testset/arrange';
import { musicXmlFromArrangement } from '../testset/musicxml';
import { PIECES } from '../testset/pieces';
import { expandPiece } from '../testset/score';
import { readMusicXml } from './musicxml';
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
    const { notes, beats, duration } = readMusicXml(new TextEncoder().encode(xml));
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
    const { notes, beats, downbeats, beatsPerBar } = readMusicXml(xml);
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
});

describe('beatQuarters', () => {
  it('counts dotted beats in compound meters and the note value otherwise', () => {
    expect(beatQuarters({ beats: 4, beatType: 4 })).toBe(1);
    expect(beatQuarters({ beats: 2, beatType: 2 })).toBe(2);
    expect(beatQuarters({ beats: 3, beatType: 8 })).toBe(0.5);
    expect(beatQuarters({ beats: 12, beatType: 8 })).toBe(1.5);
  });
});
