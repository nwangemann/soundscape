import { chordPitchClasses } from '../core/chord.ts';
import type { GroundTruth, Piece, TimedChord } from './score.ts';

/** A pitched note for the synth. */
export interface Note {
  readonly start: number;
  readonly duration: number;
  readonly midi: number;
  /** 0–1. */
  readonly velocity: number;
}

export type DrumKind = 'kick' | 'snare' | 'hat';

export interface DrumHit {
  readonly time: number;
  readonly kind: DrumKind;
  readonly velocity: number;
}

export interface Arrangement {
  readonly notes: readonly Note[];
  readonly drums: readonly DrumHit[];
}

/** Lowest note of the upper voicing (G3); voicings sit in G3–F#5. */
const VOICING_FLOOR = 55;
/** Bass notes sit in C2–B2. */
const BASS_FLOOR = 36;

/**
 * Close-position voicing nearest to the previous one, so chords move by small steps the way a
 * player's hands would, instead of every chord jumping to root position.
 */
export function voiceChord(pitchClasses: readonly number[], previous?: readonly number[]): number[] {
  const candidates: number[][] = [];
  for (let inversion = 0; inversion < pitchClasses.length; inversion++) {
    const order = [...pitchClasses.slice(inversion), ...pitchClasses.slice(0, inversion)];
    const voicing: number[] = [];
    for (const pc of order) {
      const below = voicing.at(-1) ?? VOICING_FLOOR - 1;
      voicing.push(below + 1 + ((pc - below - 1 + 120) % 12));
    }
    candidates.push(voicing);
  }
  if (previous === undefined || previous.length === 0) return candidates[0] ?? [];
  const centre = (v: readonly number[]) => v.reduce((sum, n) => sum + n, 0) / v.length;
  const target = centre(previous);
  return candidates.reduce((best, v) =>
    Math.abs(centre(v) - target) < Math.abs(centre(best) - target) ? v : best,
  );
}

/** Root of a chord in the bass register. */
export function bassNote(root: number): number {
  return BASS_FLOOR + (((root % 12) + 12) % 12);
}

/** Turn a piece's ground truth into notes and drum hits for its texture. */
export function arrange(piece: Piece, truth: GroundTruth): Arrangement {
  const beat = 60 / piece.bpm;
  const notes: Note[] = [];
  let previous: number[] | undefined;

  for (const chord of truth.chords) {
    const voicing = voiceChord(chordPitchClasses(chord), previous);
    previous = voicing;
    const bass = bassNote(chord.root);
    const length = chord.end - chord.start;
    const accent = (time: number) => (isDownbeat(truth, time) ? 0.9 : 0.7);

    switch (piece.texture) {
      case 'block':
        notes.push({ start: chord.start, duration: length, midi: bass, velocity: 0.9 });
        for (const midi of voicing) {
          notes.push({ start: chord.start, duration: length, midi, velocity: 0.7 });
        }
        break;
      case 'pulse':
        for (const time of beatsIn(chord, beat)) {
          const beatIndex = Math.round((time - chord.start) / beat);
          if (beatIndex % 2 === 0) {
            const duration = Math.min(2 * beat, chord.end - time);
            notes.push({ start: time, duration, midi: bass, velocity: 0.9 });
          }
          for (const midi of voicing) {
            const duration = Math.min(0.85 * beat, chord.end - time);
            notes.push({ start: time, duration, midi, velocity: accent(time) });
          }
        }
        break;
      case 'arpeggio': {
        notes.push({ start: chord.start, duration: length, midi: bass, velocity: 0.9 });
        const pattern = [...voicing, (voicing[0] ?? VOICING_FLOOR) + 12];
        const perBeat = piece.subdivision ?? 2;
        const step = beat / perBeat;
        const count = Math.round(length / step);
        for (let i = 0; i < count; i++) {
          const start = chord.start + i * step;
          const midi = pattern[i % pattern.length] ?? VOICING_FLOOR;
          const duration = Math.min(2 * step, chord.end - start);
          // Players lean on the beat: downbeat strongest, then the other beats, then the off-beats.
          const velocity = isDownbeat(truth, start) ? 0.9 : i % perBeat === 0 ? 0.7 : 0.45;
          notes.push({ start, duration, midi, velocity });
        }
        break;
      }
    }
  }

  return { notes, drums: piece.drums ? drumPattern(truth, beat, piece.subdivision ?? 2) : [] };
}

function beatsIn(chord: TimedChord, beat: number): number[] {
  const count = Math.round((chord.end - chord.start) / beat);
  return Array.from({ length: count }, (_, i) => chord.start + i * beat);
}

function isDownbeat(truth: GroundTruth, time: number): boolean {
  return truth.downbeats.some((d) => Math.abs(d - time) < 1e-6);
}

/**
 * Kick on the downbeat (and beat 3 in a bar of four), snare on 2 and 4, hi-hat on every
 * subdivision of the beat (eighth notes; in 12/8, the three eighths of each dotted quarter).
 */
function drumPattern(truth: GroundTruth, beat: number, perBeat: number): DrumHit[] {
  const hits: DrumHit[] = [];
  truth.beats.forEach((time, i) => {
    const position = i % truth.beatsPerBar;
    if (position === 0 || (truth.beatsPerBar === 4 && position === 2)) {
      hits.push({ time, kind: 'kick', velocity: position === 0 ? 1 : 0.85 });
    }
    if (truth.beatsPerBar === 4 && position % 2 === 1) {
      hits.push({ time, kind: 'snare', velocity: 0.8 });
    }
    hits.push({ time, kind: 'hat', velocity: 0.5 });
    for (let k = 1; k < perBeat; k++) {
      hits.push({ time: time + (k * beat) / perBeat, kind: 'hat', velocity: 0.3 });
    }
  });
  return hits;
}
