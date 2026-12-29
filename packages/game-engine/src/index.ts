import type { GameType } from '@playverse/shared';
import type { GameModule } from './core';
import { ludo } from './ludo';
import { colorClash } from './colorClash';
import { createWordBattle, wordBattle } from './wordBattle';
import type { WordEntry } from './wordBank';

export * from './core';
export * from './ludo';
export * from './colorClash';
export * from './wordBattle';
export * from './wordBank';

/**
 * Registry of games. Adding a game = implement GameModule and register it here
 * (plus a catalog entry in @playverse/shared and a board component per client).
 */
export function createGameRegistry(opts: { wordBank?: WordEntry[] } = {}): Record<GameType, GameModule> {
  return {
    ludo,
    'color-clash': colorClash,
    'word-battle': opts.wordBank ? createWordBattle(opts.wordBank) : wordBattle,
  };
}
