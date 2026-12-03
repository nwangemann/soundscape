import { useSyncExternalStore } from 'react';
import type { Player, PlayerSnapshot } from './player.ts';

/** The player's state, re-rendering when it changes (see `createPlayer`). */
export function usePlayer(player: Player): PlayerSnapshot {
  return useSyncExternalStore(player.subscribe, player.getSnapshot);
}
