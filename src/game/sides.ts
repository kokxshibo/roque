import type { Color } from 'chess.js';
import { opponentFor } from '../engine/levels';
import type { Speakers } from '../review/explain';
import type { GameSetup } from './types';

/** Comment nommer les deux camps d'une partie : « Toi » et le bot, ou les Blancs et les Noirs. */
export interface Sides {
  local: boolean;
  /** Étiquette courte d'un camp : « Toi », « Nadia », « Blancs ». */
  name: (color: Color) => string;
  speakers: Speakers;
}

export function sidesOf({ setup, playerColor }: { setup: Pick<GameSetup, 'opponent' | 'elo'>; playerColor: Color }): Sides {
  // Les parties archivées avant la partie à deux n'ont pas de champ « opponent » : ce sont des parties contre le bot.
  const local = setup.opponent === 'human';
  const bot = opponentFor(setup.elo).name;
  return {
    local,
    name: (color) => (local ? (color === 'w' ? 'Blancs' : 'Noirs') : color === playerColor ? 'Toi' : bot),
    speakers: { player: local ? null : playerColor, opponent: bot },
  };
}
