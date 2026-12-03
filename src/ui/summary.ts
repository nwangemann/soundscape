// Words for the results header. No React and no DOM types, so the wording is unit-tested in Node.
import type { KeyEstimate } from '@/core/analysis.ts';
import { keyLabel, rivalKeyNote } from '@/core/explain.ts';
import { confidenceLevel, unsureKeyHint, type ConfidenceLevel } from './confidence.ts';

/** The key segment that covers the most time; the first one wins a tie. */
export function mainKey(keys: readonly KeyEstimate[] | undefined): KeyEstimate | undefined {
  return keys?.reduce<KeyEstimate | undefined>(
    (best, key) => (!best || key.end - key.start > best.end - best.start ? key : best),
    undefined,
  );
}

/** "A", "A and B", "A, B and C". */
function list(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** How the header names the key and any change of key. */
export interface KeySummary {
  /** The main key, spelled as it is written (e.g. "A minor", "Bb major"), or "Unknown" when no key was found. */
  readonly name: string;
  /** "modulates to D major", naming the other keys in the order they first appear; absent when the piece stays in one key. */
  readonly note?: string;
  /** How sure the main key is; absent when the analysis gave no confidence. */
  readonly confidence?: ConfidenceLevel;
  /** A plain-language warning when the main key is uncertain. */
  readonly hint?: string;
  /** True when the listener set the main key. */
  readonly userSet?: true;
}

export function summarizeKeys(keys: readonly KeyEstimate[] | undefined): KeySummary {
  const main = mainKey(keys);
  if (!main || !keys) return { name: 'Unknown' };
  const name = keyLabel(main.tonic, main.mode);
  const others = [...new Set(keys.map((key) => keyLabel(key.tonic, key.mode)))].filter(
    (other) => other !== name,
  );
  const confidence = confidenceLevel(main.confidence);
  return {
    name,
    ...(others.length > 0 && { note: `modulates to ${list(others)}` }),
    ...(confidence && { confidence }),
    ...(confidence === 'low' && { hint: unsureKeyHint(rivalKeyNote(main)) }),
    ...(main.userSet && { userSet: true as const }),
  };
}

/**
 * The line that offers a key the listener's corrections point to: "Your corrected chords fit
 * E minor better than G major."
 */
export function keySuggestionText(suggested: string, current: string): string {
  return `Your corrected chords fit ${suggested} better than ${current}.`;
}

/** Tempo rounded to whole beats per minute, e.g. "112 BPM". */
export function formatTempo(bpm: number | undefined): string {
  return bpm === undefined || !Number.isFinite(bpm) || bpm <= 0
    ? 'Unknown'
    : `${Math.round(bpm)} BPM`;
}

/** The meter as the header names it: "4 beats per bar", "1 beat per bar". */
export function formatMeter(beatsPerBar: number): string {
  return `${beatsPerBar} ${beatsPerBar === 1 ? 'beat' : 'beats'} per bar`;
}

/** The header's note when the bar placement is unsure, and how to fix it. */
export const BARS_GUESS_NOTE =
  'Bar lines are a guess: set the beats per bar here, or pick a chord and choose “A bar starts here”.';

/** A short duration: "0.8 s" under 10 s, "12 s" under a minute, then "1 min 5 s". */
export function formatDuration(seconds: number): string {
  if (seconds < 9.95) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}
