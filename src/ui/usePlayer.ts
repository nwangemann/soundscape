import { useSyncExternalStore } from 'react';
import type { Player, PlayerSnapshot } from './player.ts';
import type { PracticeAudio, PracticeAudioSnapshot } from './practice/engine.ts';

/** The player's state, re-rendering when it changes (see `createPlayer`). */
export function usePlayer(player: Player): PlayerSnapshot {
  return useSyncExternalStore(player.subscribe, player.getSnapshot);
}

/** The click track's settings, re-rendering when they change (see `createPracticeAudio`). */
export function usePracticeAudio(practice: PracticeAudio): PracticeAudioSnapshot {
  return useSyncExternalStore(practice.subscribe, practice.getSnapshot);
}
