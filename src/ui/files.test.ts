import { describe, expect, it } from 'vitest';
import { describeError, firstFile, rejectFile, scoreFormat, stageLabel } from './files.ts';

const file = (name: string, type = '', size = 1000) => ({ name, type, size });

describe('rejectFile', () => {
  it('accepts audio by MIME type', () => {
    expect(rejectFile(file('song', 'audio/mpeg'))).toBeUndefined();
    expect(rejectFile(file('clip.mp4', 'video/mp4'))).toBeUndefined();
  });

  it('accepts audio by extension when the browser gives no type', () => {
    for (const name of ['a.flac', 'b.OPUS', 'c.m4a', 'd.aiff', 'e.wav'])
      expect(rejectFile(file(name))).toBeUndefined();
  });

  it('rejects other files in plain words', () => {
    expect(rejectFile(file('notes.txt', 'text/plain'))).toBe(
      "notes.txt doesn't look like an audio, MIDI or MusicXML file. Try a WAV, MP3, M4A, FLAC, OGG, MIDI or MusicXML file.",
    );
    expect(rejectFile(file('photo.jpg', 'image/jpeg'))).toMatch(/doesn't look like an audio/);
    expect(rejectFile(file('README'))).toMatch(/doesn't look like an audio/);
  });

  it('accepts MIDI files by extension or type, and tells them apart', () => {
    for (const f of [file('song.mid'), file('SONG.MIDI'), file('x', 'audio/midi')]) {
      expect(rejectFile(f)).toBeUndefined();
      expect(scoreFormat(f)).toBe('midi');
    }
    expect(scoreFormat(file('x', 'audio/x-midi'))).toBe('midi');
    expect(scoreFormat(file('song.wav', 'audio/wav'))).toBeUndefined();
  });

  it('accepts MusicXML, plain or compressed (.mxl)', () => {
    const types = [
      file('song.musicxml'),
      file('Song.XML', 'text/xml'),
      file('x', 'application/vnd.recordare.musicxml+xml'),
      file('song.mxl'),
      file('SONG.MXL', 'application/zip'),
      file('x', 'application/vnd.recordare.musicxml'),
    ];
    for (const f of types) {
      expect(rejectFile(f)).toBeUndefined();
      expect(scoreFormat(f)).toBe('musicxml');
    }
  });

  it('rejects an empty file', () => {
    expect(rejectFile(file('silence.wav', 'audio/wav', 0))).toBe('silence.wav is empty.');
  });
});

describe('describeError', () => {
  const song = file('song.wav', 'audio/wav');

  it('explains a failed decode without the browser jargon', () => {
    const message = describeError(new Error('Unable to decode audio data'), song, 'decoding');
    expect(message).toMatch(/couldn't read the audio in song\.wav/);
    expect(message).not.toMatch(/Unable to decode/);
  });

  it('recognises an EncodingError at any stage', () => {
    const error = { name: 'EncodingError', message: 'x' };
    expect(describeError(error, song, 'chords')).toMatch(/couldn't read the audio/);
  });

  it('explains running out of memory', () => {
    expect(describeError(new RangeError('Array buffer allocation failed'), song, 'decoding')).toBe(
      'song.wav is too long to analyse in this browser: it ran out of memory. Try a shorter excerpt.',
    );
  });

  it('says a MIDI file could not be read, with the reason', () => {
    const error = { name: 'ScoreError', message: 'The MIDI file has no pitched notes.' };
    expect(describeError(error, file('drums.mid'), 'reading')).toBe(
      "drums.mid couldn't be read as a MIDI file. The MIDI file has no pitched notes.",
    );
    const xml = { name: 'ScoreError', message: 'The MusicXML file has no pitched notes.' };
    expect(describeError(xml, file('rests.musicxml'), 'reading')).toBe(
      "rests.musicxml couldn't be read as a MusicXML file. The MusicXML file has no pitched notes.",
    );
    const zip = { name: 'ScoreError', message: 'The archive is damaged or incomplete.' };
    expect(describeError(zip, file('song.mxl'), 'reading')).toBe(
      "song.mxl couldn't be read as a MusicXML file. The archive is damaged or incomplete.",
    );
  });

  it('passes on the message of a failure inside the analysis', () => {
    expect(describeError(new Error('boom'), song, 'beats')).toBe(
      'The analysis of song.wav stopped with an error: boom',
    );
    expect(describeError('odd', song, 'mono')).toMatch(/error: odd$/);
  });
});

describe('stageLabel', () => {
  it('names the step that runs next', () => {
    expect(stageLabel('decoding')).toBe('Decoding the audio');
    expect(stageLabel('reading')).toBe('Reading the score');
    expect(stageLabel('rendering')).toBe('Rendering the notes for playback');
    expect(stageLabel('mono')).toBe('Measuring pitch content');
    expect(stageLabel('chroma')).toBe('Finding note onsets');
    expect(stageLabel('keys')).toBe('Reading the harmony');
    expect(stageLabel('harmony')).toBe('Finding the sections');
    expect(stageLabel('sections')).toBe('Finishing');
  });
});

describe('firstFile', () => {
  it('takes the first of several files and copes with none', () => {
    expect(firstFile(['a', 'b'])).toBe('a');
    expect(firstFile([])).toBeUndefined();
    expect(firstFile(null)).toBeUndefined();
  });
});
