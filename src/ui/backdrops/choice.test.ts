import { describe, expect, it } from 'vitest';
import {
  BACKDROPS,
  BACKDROP_STORAGE_KEY,
  backdropLabel,
  loadBackdrop,
  nextBackdrop,
  parseStored,
  saveBackdrop,
  type BackdropId,
} from './choice.ts';

describe('nextBackdrop', () => {
  it('walks the list in order and wraps to the first', () => {
    let id: BackdropId = BACKDROPS[0].id;
    const seen: BackdropId[] = [id];
    for (let i = 1; i < BACKDROPS.length; i++) {
      id = nextBackdrop(id);
      seen.push(id);
    }
    expect(seen).toEqual(BACKDROPS.map((b) => b.id));
    expect(nextBackdrop(id)).toBe(BACKDROPS[0].id);
  });

  it('starts at Waveform and ends at Off', () => {
    expect(BACKDROPS[0].id).toBe('waveform');
    expect(BACKDROPS.at(-1)?.id).toBe('off');
    expect(backdropLabel('off')).toBe('Off');
  });
});

describe('parseStored', () => {
  it('reads a known id', () => {
    expect(parseStored('off')).toBe('off');
  });

  it('reads junk and missing values as Waveform', () => {
    expect(parseStored(null)).toBe('waveform');
    expect(parseStored(undefined)).toBe('waveform');
    expect(parseStored('')).toBe('waveform');
    expect(parseStored('Off')).toBe('waveform');
    expect(parseStored('constructor')).toBe('waveform');
  });
});

describe('storage', () => {
  const throwing = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };

  it('keeps the choice under its key', () => {
    const kept = new Map<string, string>();
    saveBackdrop({ setItem: (k, v) => kept.set(k, v) }, 'off');
    expect(kept.get(BACKDROP_STORAGE_KEY)).toBe('off');
    expect(loadBackdrop({ getItem: (k) => kept.get(k) ?? null })).toBe('off');
  });

  it('ignores storage that throws or is missing', () => {
    expect(loadBackdrop(throwing)).toBe('waveform');
    expect(loadBackdrop(undefined)).toBe('waveform');
    expect(() => saveBackdrop(throwing, 'off')).not.toThrow();
  });
});
