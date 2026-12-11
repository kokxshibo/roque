import { Chess, type Color } from 'chess.js';
import { winChance, type Verdict } from '../engine/score';
import type { PlayedMove } from '../game/types';
import { captureGain, findSacrifice } from './material';
import type { Grade, ReviewedPosition } from './types';

/** Seuils en chances de gain perdues, les mêmes que ceux publiés par chess.com. */
const EXCELLENT = 0.02;
const GOOD = 0.05;
const INACCURACY = 0.1;
const MISTAKE = 0.2;

/** Un mat annoncé en plus de coups que cela n'est pas une occasion évidente. */
const OBVIOUS_MATE = 5;
/** Écart avec le deuxième choix à partir duquel un coup est le seul bon. */
const ONLY_MOVE_GAP = 0.15;
/** Une position déjà gagnée sans le sacrifice ne le rend pas brillant. */
const ALREADY_WINNING = 0.93;

/** Chances de gain (0 à 1) vues par `color`. */
export const chanceFor = (verdict: Verdict, color: Color): number =>
  color === 'w' ? winChance(verdict) : 1 - winChance(verdict);

/** Nombre de coups avant le mat donné par `color`, ou null s'il n'y en a pas. */
export function mateFor(verdict: Verdict, color: Color): number | null {
  if (verdict.kind !== 'mate') return null;
  const moves = color === 'w' ? verdict.value : -verdict.value;
  return moves > 0 ? moves : null;
}

/** Chances de gain abandonnées par un coup, par rapport au meilleur choix. */
export function chanceLost(move: PlayedMove, before: ReviewedPosition, after: ReviewedPosition): number {
  // Le premier choix ne coûte rien, même si l'analyse du coup suivant revoit l'évaluation.
  if (before.choices[0]?.moves[0] === move.uci) return 0;
  return Math.max(chanceFor(before.verdict, move.color) - chanceFor(after.verdict, move.color), 0);
}

interface GradeContext {
  move: PlayedMove;
  fenBefore: string;
  before: ReviewedPosition;
  after: ReviewedPosition;
  /** Coup adverse précédent et ce qu'il a coûté. */
  previous: { move: PlayedMove; lost: number } | null;
  inTheory: boolean;
}

export function gradeMove(context: GradeContext): Grade {
  const { move, fenBefore, before, after, previous, inTheory } = context;
  const legalMoves = new Chess(fenBefore).moves().length;
  if (legalMoves === 1) return 'forced';

  const lost = chanceLost(move, before, after);
  if (inTheory && lost < INACCURACY) return 'book';

  const chance = chanceFor(after.verdict, move.color);
  const mateMissed = missedMate(move, before, after);
  if (mateMissed !== null && mateMissed <= OBVIOUS_MATE && chance >= 0.5) return 'miss';

  const allowed = allowedMate(move, before, after);
  if (allowed !== null) {
    // Laisser un mat reste une faute même dans une position perdue, et une gaffe sinon.
    if (chanceFor(before.verdict, move.color) >= 0.3) return 'blunder';
    if (lost < INACCURACY) return 'inaccuracy';
  }

  if (lost >= INACCURACY) {
    // L'adversaire venait de se tromper, et on le laisse simplement revenir où il en était.
    const squandered =
      previous !== null &&
      previous.lost >= INACCURACY &&
      chance >= 0.4 &&
      lost <= previous.lost + EXCELLENT;
    if (squandered) return 'miss';
    return lost >= MISTAKE ? 'blunder' : 'mistake';
  }
  if (lost >= GOOD) return 'inaccuracy';

  const best = isBest(move, before, after);
  const second = before.choices[1];
  const secondChance = second ? chanceFor(second.verdict, move.color) : 1;
  if (
    (best || lost < EXCELLENT) &&
    chance >= 0.5 &&
    secondChance < ALREADY_WINNING &&
    findSacrifice(fenBefore, move)
  ) {
    return 'brilliant';
  }
  if (best) return isOnlyMove(context, secondChance) ? 'great' : 'best';
  return lost < EXCELLENT ? 'excellent' : 'good';
}

/** Mat que le coup permet à l'adversaire alors qu'il pouvait l'éviter, en nombre de coups. */
export function allowedMate(move: PlayedMove, before: ReviewedPosition, after: ReviewedPosition): number | null {
  const opponent = move.color === 'w' ? 'b' : 'w';
  if (mateFor(before.verdict, opponent) !== null) return null;
  return mateFor(after.verdict, opponent);
}

/** Mat que le coup a laissé passer, en nombre de coups. */
export function missedMate(move: PlayedMove, before: ReviewedPosition, after: ReviewedPosition): number | null {
  if (after.verdict.kind === 'mated' || mateFor(after.verdict, move.color) !== null) return null;
  return mateFor(before.verdict, move.color);
}

/** Premier choix du moteur, ou coup qui mate tout aussi vite. */
function isBest(move: PlayedMove, before: ReviewedPosition, after: ReviewedPosition): boolean {
  if (before.choices[0]?.moves[0] === move.uci || after.verdict.kind === 'mated') return true;
  const fastest = mateFor(before.verdict, move.color);
  const remaining = mateFor(after.verdict, move.color);
  return fastest !== null && remaining !== null && remaining + 1 <= fastest;
}

/** Le coup était nettement au-dessus des autres, sans être une simple reprise ou une pièce offerte. */
function isOnlyMove({ move, fenBefore, before, after, previous }: GradeContext, secondChance: number): boolean {
  const chance = chanceFor(before.verdict, move.color);
  if (chance - secondChance < ONLY_MOVE_GAP || chance < 0.35 || after.verdict.kind === 'mated') return false;
  if (!move.captured) return true;
  if (previous?.move.captured && previous.move.to === move.to) return false;
  return captureGain(new Chess(fenBefore), move.to) < 1;
}
