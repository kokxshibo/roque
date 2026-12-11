import type { Chess, Color } from 'chess.js';
import { opposite, parsePieces } from './board';

export type EndReason =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'stalemate'
  | 'insufficient'
  | 'repetition'
  | 'fifty-moves'
  | 'agreement'
  | 'timeout-insufficient';

export interface GameResult {
  winner: Color | null;
  reason: EndReason;
}

/** Fin de partie imposée par les règles dans la position courante. */
export function detectResult(chess: Chess): GameResult | null {
  if (chess.isCheckmate()) return { winner: opposite(chess.turn()), reason: 'checkmate' };
  if (chess.isStalemate()) return { winner: null, reason: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty-moves' };
  return null;
}

/** Au temps, on ne gagne que s'il reste de quoi mater. */
export function resolveTimeout(fen: string, flagged: Color): GameResult {
  const winner = opposite(flagged);
  return hasMatingMaterial(fen, winner)
    ? { winner, reason: 'timeout' }
    : { winner: null, reason: 'timeout-insufficient' };
}

export function hasMatingMaterial(fen: string, color: Color): boolean {
  const pieces = parsePieces(fen).filter((piece) => piece.type !== 'k');
  const own = pieces.filter((piece) => piece.color === color).map((piece) => piece.type);
  if (own.some((type) => type === 'p' || type === 'r' || type === 'q')) return true;
  if (own.length <= 1) return false;
  // Deux cavaliers ne forcent pas le mat contre un roi seul.
  const opponentIsBare = pieces.every((piece) => piece.color === color);
  return !(own.length === 2 && own.every((type) => type === 'n') && opponentIsBare);
}

export function resultTag(result: GameResult | null): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (!result) return '*';
  if (!result.winner) return '1/2-1/2';
  return result.winner === 'w' ? '1-0' : '0-1';
}

const REASONS: Record<EndReason, string> = {
  checkmate: 'par échec et mat',
  resignation: 'par abandon',
  timeout: 'au temps',
  stalemate: 'par pat',
  insufficient: 'par manque de matériel',
  repetition: 'par triple répétition',
  'fifty-moves': 'par la règle des 50 coups',
  agreement: 'par accord mutuel',
  'timeout-insufficient': 'temps écoulé, mais matériel insuffisant pour mater',
};

export const describeReason = (result: GameResult): string => REASONS[result.reason];
