import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { START_FEN } from '../chess/board';
import { toPlayedMove } from '../game/store';
import type { PlayedMove } from '../game/types';
import { crossCheck } from './analyse';
import { chanceLost, gradeMove } from './grade';
import { isTheory } from './theory';
import type { GameReview, Grade, ReviewedPosition } from './types';

/**
 * Variante jouée à la main pendant la relecture : elle quitte la partie après `startPly` coups.
 * `step` est le nombre de coups de la variante affichés sur l'échiquier.
 */
export interface Exploration {
  startPly: number;
  moves: PlayedMove[];
  step: number;
}

/** Joue un coup UCI depuis `fen`. Null s'il est illégal. */
export function playUci(fen: string, uci: string): PlayedMove | null {
  return playSquares(fen, uci.slice(0, 2) as Square, uci.slice(2, 4) as Square, (uci[4] as PieceSymbol) || undefined);
}

export function playSquares(fen: string, from: Square, to: Square, promotion?: PieceSymbol): PlayedMove | null {
  const chess = new Chess(fen);
  try {
    const move = chess.move({ from, to, promotion });
    return toPlayedMove(move, chess.isCheck());
  } catch {
    return null;
  }
}

/** Coups UCI depuis le début jusqu'à la position après `count` coups de la variante. */
export function pathTo(gameMoves: readonly PlayedMove[], exploration: Exploration, count: number): string[] {
  return [...gameMoves.slice(0, exploration.startPly), ...exploration.moves.slice(0, count)].map((move) => move.uci);
}

export const pathKey = (path: readonly string[]): string => path.join(' ');

export const explorationFen = (gameMoves: readonly PlayedMove[], exploration: Exploration): string =>
  exploration.moves[exploration.step - 1]?.fen ?? gameMoves[exploration.startPly - 1]?.fen ?? START_FEN;

/**
 * Ajoute un coup à la variante, à l'endroit affiché. Si c'est le coup déjà prévu, on avance ;
 * sinon la suite est remplacée.
 */
export function branchWith(exploration: Exploration, move: PlayedMove): Exploration {
  if (exploration.moves[exploration.step]?.uci === move.uci) return { ...exploration, step: exploration.step + 1 };
  return { ...exploration, moves: [...exploration.moves.slice(0, exploration.step), move], step: exploration.step + 1 };
}

export interface BranchReview {
  /** Bilan prolongé par la variante : la partie jusqu'au départ, puis les coups essayés. */
  review: GameReview;
  /** Coups correspondants. */
  moves: PlayedMove[];
  /** Note de chaque coup de la variante ; absente tant que son analyse n'est pas prête. */
  grades: (Grade | undefined)[];
}

/**
 * Note les coups de la variante avec exactement la méthode du bilan. `analysed` associe le
 * chemin d'une position (coups UCI) à son analyse.
 */
export function reviewBranch(
  gameMoves: readonly PlayedMove[],
  review: GameReview,
  exploration: Exploration,
  analysed: ReadonlyMap<string, ReviewedPosition>,
): BranchReview {
  const { startPly } = exploration;
  const moves = [...gameMoves.slice(0, startPly), ...exploration.moves];
  const fens = [START_FEN, ...moves.map((move) => move.fen)];
  const positions: (ReviewedPosition | undefined)[] = [
    ...review.positions.slice(0, startPly + 1),
    ...exploration.moves.map((_, i) => analysed.get(pathKey(pathTo(gameMoves, exploration, i + 1)))),
  ];
  // Un coup n'est théorique que si toutes les positions depuis le début le sont.
  let inTheory = gameMoves.slice(0, startPly).every((move) => isTheory(move.fen));

  const grades: (Grade | undefined)[] = [];
  for (let i = 0; i < exploration.moves.length; i++) {
    const ply = startPly + i;
    const move = moves[ply]!;
    inTheory &&= isTheory(move.fen);
    const before = positions[ply];
    const after = positions[ply + 1];
    if (!before || !after) {
      grades.push(undefined);
      continue;
    }
    positions[ply] = crossCheck(move, fens[ply]!, before, after);
    const previousMove = moves[ply - 1];
    const previousBefore = positions[ply - 1];
    grades.push(
      gradeMove({
        move,
        fenBefore: fens[ply]!,
        before: positions[ply]!,
        after,
        previous:
          previousMove && previousBefore
            ? { move: previousMove, lost: chanceLost(previousMove, previousBefore, positions[ply]!) }
            : null,
        inTheory,
      }),
    );
  }

  const placeholder: ReviewedPosition = { verdict: { kind: 'drawn' }, choices: [] };
  return {
    review: {
      ...review,
      positions: positions.map((position) => position ?? placeholder),
      grades: [...review.grades.slice(0, startPly), ...grades.map((grade) => grade ?? 'good')],
    },
    moves,
    grades,
  };
}
