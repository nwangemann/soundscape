/**
 * The chord backing's voice: one oscillator per note with a wave shaped like the project's synth
 * (ten harmonics falling as 1/k^1.5), a quick attack, a slow piano-like decay and a short release
 * at the note's end. The arithmetic is pure and unit-tested; `playNote` does the Web Audio part.
 */

/** Harmonics in the wave, and how fast they fall off. */
const HARMONICS = 10;
const ROLL_OFF = 1.5;
/** Envelope, in seconds. */
export const ATTACK_SECONDS = 0.008;
export const DECAY_SECONDS = 1.4;
export const RELEASE_SECONDS = 0.08;
/** Peak gain of a note at full velocity: a five-note chord stays under full scale. */
const NOTE_PEAK = 0.15;

/** The wave's sine amplitudes, index k for harmonic k (index 0, the DC term, is 0). */
export function harmonicAmplitudes(): number[] {
  return Array.from({ length: HARMONICS + 1 }, (_, k) => (k === 0 ? 0 : 1 / k ** ROLL_OFF));
}

/** A note's peak gain at `velocity` (0–1). */
export const notePeak = (velocity: number) => NOTE_PEAK * Math.min(1, Math.max(0, velocity));

/** The envelope's level `held` seconds after the attack ends, from `peak`. */
export const decayedLevel = (peak: number, held: number) =>
  peak * Math.exp(-Math.max(0, held) / DECAY_SECONDS);

/** Equal-tempered frequency of MIDI note `pitch` (A4 = 69 = 440 Hz). */
export const frequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

const waves = new WeakMap<BaseAudioContext, PeriodicWave>();

function wave(context: BaseAudioContext): PeriodicWave {
  let shape = waves.get(context);
  if (!shape) {
    const imag = harmonicAmplitudes();
    shape = context.createPeriodicWave(
      imag.map(() => 0),
      imag,
    );
    waves.set(context, shape);
  }
  return shape;
}

export interface VoiceNote {
  readonly pitch: number;
  readonly velocity: number;
}

/**
 * Play `note` into `destination` from context time `when` for `seconds`, then release. Returns its
 * oscillator (which fires `ended`) and its envelope (disconnecting it silences the note at once).
 */
export function playNote(
  context: BaseAudioContext,
  destination: AudioNode,
  note: VoiceNote,
  when: number,
  seconds: number,
): { readonly oscillator: OscillatorNode; readonly envelope: GainNode } {
  const oscillator = context.createOscillator();
  oscillator.setPeriodicWave(wave(context));
  oscillator.frequency.value = frequency(note.pitch);
  const envelope = context.createGain();
  const peak = notePeak(note.velocity);
  const held = Math.max(seconds, ATTACK_SECONDS);
  const { gain } = envelope;
  gain.setValueAtTime(0, when);
  gain.linearRampToValueAtTime(peak, when + ATTACK_SECONDS);
  gain.setTargetAtTime(0, when + ATTACK_SECONDS, DECAY_SECONDS);
  // Pick the decay up where it is at the note's end, then release to silence.
  gain.setValueAtTime(decayedLevel(peak, held - ATTACK_SECONDS), when + held);
  gain.linearRampToValueAtTime(0, when + held + RELEASE_SECONDS);
  oscillator.connect(envelope).connect(destination);
  oscillator.start(when);
  oscillator.stop(when + held + RELEASE_SECONDS);
  return { oscillator, envelope };
}
