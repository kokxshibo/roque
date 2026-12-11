import type { Color, Square } from 'chess.js';
import { parsePieces, toCoords, toSquare } from './board';

const ROOK_RAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const BISHOP_RAYS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const KNIGHT_JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]] as const;

/**
 * Cases qu'une pièce pourrait atteindre au prochain coup. Les pièces intermédiaires
 * sont ignorées, car la position aura changé ; la légalité est vérifiée au moment de jouer.
 */
export function premoveTargets(fen: string, from: Square): Square[] {
  const piece = parsePieces(fen).find((p) => p.square === from);
  if (!piece) return [];
  const origin = toCoords(from, 'w');
  const at = (dc: number, dr: number) => toSquare({ col: origin.col + dc, row: origin.row + dr }, 'w');
  const steps = (moves: readonly (readonly [number, number])[]) => moves.map(([c, r]) => at(c, r));
  const slide = (rays: readonly (readonly [number, number])[]) =>
    rays.flatMap(([c, r]) => Array.from({ length: 7 }, (_, i) => at(c * (i + 1), r * (i + 1))));

  const targets = (): (Square | null)[] => {
    switch (piece.type) {
      case 'n':
        return steps(KNIGHT_JUMPS);
      case 'b':
        return slide(BISHOP_RAYS);
      case 'r':
        return slide(ROOK_RAYS);
      case 'q':
        return slide([...ROOK_RAYS, ...BISHOP_RAYS]);
      case 'k':
        return [...steps([...ROOK_RAYS, ...BISHOP_RAYS]), ...castlingTargets(fen, piece.color)];
      case 'p': {
        const forward = piece.color === 'w' ? -1 : 1;
        const onHomeRank = origin.row === (piece.color === 'w' ? 6 : 1);
        return [at(0, forward), at(-1, forward), at(1, forward), onHomeRank ? at(0, 2 * forward) : null];
      }
    }
  };
  return targets().filter((square): square is Square => square !== null);
}

function castlingTargets(fen: string, color: Color): Square[] {
  const rights = fen.split(' ')[2] ?? '';
  const rank = color === 'w' ? 1 : 8;
  const targets: Square[] = [];
  if (rights.includes(color === 'w' ? 'K' : 'k')) targets.push(`g${rank}` as Square);
  if (rights.includes(color === 'w' ? 'Q' : 'q')) targets.push(`c${rank}` as Square);
  return targets;
}
