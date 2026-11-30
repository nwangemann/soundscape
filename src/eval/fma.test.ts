import { describe, expect, it } from 'vitest';
import { ANALYZERS } from './analyzers';
import { emptyLabels, fmaTruth, isLabelled, type FmaLabels, type FmaTrack } from './fma';
import { scorePiece } from './metrics';

const track: FmaTrack = {
  id: 'artist-song',
  artist: 'Artist',
  title: 'Song',
  album: 'Album',
  style: 'indie-rock',
  page: 'https://freemusicarchive.org/music/artist/album/song/',
  file: 'https://files.freemusicarchive.org/song.mp3',
  bytes: 1000,
  licence: 'CC BY 4.0',
};

const labels: FmaLabels = {
  ...emptyLabels('artist-song'),
  labelledBy: 'tester',
  bpm: 120,
  beatsPerBar: 2,
  beats: [1.5, 0.5, 1, 2],
  keys: [
    { start: 0, key: 'C major' },
    { start: 3, key: 'A minor' },
  ],
  chords: [
    { start: 2, chord: 'C:maj' },
    { start: 0.5, chord: 'G:7' },
    { start: 3, chord: 'N' },
    { start: 3.5, chord: 'A:min' },
  ],
  end: 5,
};

describe('isLabelled', () => {
  it('needs a key and chords', () => {
    expect(isLabelled(emptyLabels('x'))).toBe(false);
    expect(isLabelled(labels)).toBe(true);
  });
});

describe('fmaTruth', () => {
  const truth = fmaTruth(track, labels, 6);

  it('runs each change until the next one, the last until the labelled end', () => {
    expect(truth.keys.map((k) => [k.name, k.start, k.end])).toEqual([
      ['C major', 0, 3],
      ['A minor', 3, 5],
    ]);
    expect(truth.chords.map((c) => [c.label, c.start, c.end, c.numeral])).toEqual([
      ['G:7', 0.5, 2, 'V'],
      ['C:maj', 2, 3, 'I'],
      ['A:min', 3.5, 5, 'i'],
    ]);
  });

  it('sorts tapped beats and takes every bar-th one as a downbeat', () => {
    expect(truth.beats).toEqual([0.5, 1, 1.5, 2]);
    expect(truth.downbeats).toEqual([0.5, 1.5]);
    expect(truth.beatAudible).toBe(true);
    expect(truth.style).toBe('indie-rock');
  });

  it('leaves tempo and beats unscored when they are not labelled', () => {
    const untimed = fmaTruth(track, { ...labels, bpm: null, beats: [] }, 6);
    const score = scorePiece(
      untimed,
      ANALYZERS.oracle({ samples: new Float32Array(0), sampleRate: 44100 }, untimed),
    );
    expect(score.tempo).toBeUndefined();
    expect(score.beats).toBeUndefined();
    const tempoOnly = fmaTruth(track, { ...labels, beats: [] }, 6);
    const scored = scorePiece(
      tempoOnly,
      ANALYZERS.oracle({ samples: new Float32Array(0), sampleRate: 44100 }, tempoOnly),
    );
    expect(scored.tempo?.correct).toBe(true);
    expect(scored.beats).toBeUndefined();
  });
});
