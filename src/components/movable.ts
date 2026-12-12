import { Chess, type Color, type Square } from 'chess.js';
import type { Movable, Target } from './Board';

/** Coups jouables dans une position libre (relecture, problèmes), éventuellement pour un seul camp. */
export function freeMovable(fen: string, only?: Color): Movable | null {
  const chess = new Chess(fen);
  if (chess.isGameOver() || (only && chess.turn() !== only)) return null;
  const bySquare = new Map<Square, Target[]>();
  for (const move of chess.moves({ verbose: true })) {
    const targets = bySquare.get(move.from) ?? [];
    if (!targets.some((target) => target.to === move.to)) {
      targets.push({ to: move.to, capture: Boolean(move.captured), promotion: Boolean(move.promotion) });
    }
    bySquare.set(move.from, targets);
  }
  return { color: chess.turn(), mode: 'move', targets: (from) => bySquare.get(from) ?? [] };
}
