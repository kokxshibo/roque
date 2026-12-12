import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { START_FEN } from '../chess/board';
import { frenchSan, pieceName } from '../chess/notation';
import { toPlayedMove } from '../game/store';
import type { PlayedMove } from '../game/types';

/** Coups qui donnent mat immédiatement, au format UCI. */
export function matingMoves(chess: Chess): string[] {
  const mates: string[] = [];
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move);
    if (chess.isCheckmate()) mates.push(move.lan);
    chess.undo();
  }
  return mates;
}

export interface Puzzle {
  id: string;
  /** Coups depuis la position initiale : le dernier est celui de l'adversaire, juste avant le problème. */
  moves: readonly string[];
  /** L'unique coup qui mate. */
  solution: string;
  tier: Tier;
}

export const TIERS = ['facile', 'moyen', 'difficile', 'expert'] as const;
export type Tier = (typeof TIERS)[number];

export interface PuzzleBoard {
  /** Position avant le dernier coup adverse, montrée en premier. */
  before: string;
  /** Dernier coup adverse, joué sous les yeux du joueur au lancement. */
  lastMove: PlayedMove;
  /** Position à résoudre. */
  fen: string;
  /** Camp qui doit mater. */
  turn: Color;
}

/** Rejoue les coups du problème depuis la position initiale : la position est donc forcément atteignable. */
export function setUpPuzzle(puzzle: Pick<Puzzle, 'moves'>): PuzzleBoard {
  const chess = new Chess();
  let lastMove: PlayedMove | null = null;
  let before = START_FEN;
  for (const uci of puzzle.moves) {
    before = chess.fen();
    lastMove = toPlayedMove(chess.move(uci), chess.isCheck());
  }
  if (!lastMove) throw new Error('Un problème doit comporter au moins un coup.');
  return { before, lastMove, fen: chess.fen(), turn: chess.turn() };
}

const PIECE_ARTICLES: Record<PieceSymbol, string> = {
  p: 'Le pion',
  n: 'Le cavalier',
  b: 'Le fou',
  r: 'La tour',
  q: 'La dame',
  k: 'Le roi',
};

/**
 * Pourquoi un coup ne mate pas, d'après les réponses réellement possibles :
 * pas d'échec, pat, prise de la pièce qui donne échec, fuite du roi ou interposition.
 */
export function explainMiss(fen: string, uci: string): string {
  const chess = new Chess(fen);
  const move = chess.move(uci);
  if (chess.isCheckmate()) return 'Échec et mat.';
  if (chess.isStalemate()) {
    return 'Pat : le roi adverse n’a plus aucun coup, mais il n’est pas en échec. La partie serait nulle.';
  }
  if (!chess.isCheck()) return 'Ce coup ne donne pas échec.';
  const replies = chess.moves({ verbose: true });
  const captureOfChecker = replies.find((reply) => reply.to === move.to && reply.captured);
  if (captureOfChecker) {
    return `${PIECE_ARTICLES[move.promotion ?? move.piece]} peut être pris${feminine(move.promotion ?? move.piece) ? 'e' : ''} : ${frenchSan(captureOfChecker.san)}.`;
  }
  const escape = replies.find((reply) => reply.piece === 'k');
  if (escape) return `Le roi s’échappe en ${escape.to}${escape.captured ? `, en prenant ${article(escape.captured)}` : ''}.`;
  const block = replies[0]!;
  return `L’échec peut être paré : ${frenchSan(block.san)}.`;
}

const feminine = (type: PieceSymbol) => type === 'r' || type === 'q';
const article = (type: PieceSymbol) => `${feminine(type) ? 'la' : 'le'} ${pieceName(type)}`;

/** Caractéristiques d'un mat en 1 qui le rendent plus ou moins facile à voir. */
export interface MateFeatures {
  legalMoves: number;
  /** Coups qui donnent échec sans mater : autant de fausses pistes. */
  decoyChecks: number;
  capture: boolean;
  piece: PieceSymbol;
  promotion: PieceSymbol | null;
  castling: boolean;
  enPassant: boolean;
  /** L'échec vient d'une autre pièce que celle qui bouge. */
  discovered: boolean;
  doubleCheck: boolean;
  /** Le camp qui mate est lui-même en échec avant de jouer. */
  inCheck: boolean;
  /** La case d'arrivée semble défendue par l'adversaire. */
  contested: boolean;
  /** Longueur du déplacement, en cases. */
  distance: number;
  pieces: number;
}

export function mateFeatures(fen: string, solution: string): MateFeatures {
  const chess = new Chess(fen);
  const inCheck = chess.isCheck();
  const legal = chess.moves({ verbose: true });
  const checks = legal.filter((move) => /[+#]$/.test(move.san));
  const defender: Color = chess.turn() === 'w' ? 'b' : 'w';
  const move = legal.find((candidate) => candidate.lan === solution)!;
  const contested = chess.isAttacked(move.to, defender);
  chess.move(move);
  const king = findKing(chess, defender);
  const checkers = chess.attackers(king, move.color);
  return {
    legalMoves: legal.length,
    decoyChecks: checks.length - 1,
    capture: Boolean(move.captured),
    piece: move.piece,
    promotion: move.promotion ?? null,
    castling: move.isKingsideCastle() || move.isQueensideCastle(),
    enPassant: move.isEnPassant(),
    discovered: !checkers.includes(move.to),
    doubleCheck: checkers.length > 1,
    inCheck,
    contested,
    distance: chebyshev(move),
    pieces: chess.board().flat().filter(Boolean).length,
  };
}

function findKing(chess: Chess, color: Color): Square {
  return chess.findPiece({ type: 'k', color })[0]!;
}

function chebyshev({ from, to }: Pick<Move, 'from' | 'to'>): number {
  const file = Math.abs(from.charCodeAt(0) - to.charCodeAt(0));
  const rank = Math.abs(Number(from[1]) - Number(to[1]));
  return Math.max(file, rank);
}

const PIECE_DIFFICULTY: Record<PieceSymbol, number> = { q: -0.3, r: 0, b: 0.4, n: 1.2, p: 1.2, k: 3 };

/** Score de difficulté : plus il est élevé, plus le mat est difficile à trouver. */
export function difficulty(features: MateFeatures): number {
  return (
    features.decoyChecks * 0.8 +
    features.legalMoves / 12 +
    (features.capture ? 0 : 1.2) +
    PIECE_DIFFICULTY[features.piece] +
    (features.promotion ? (features.promotion === 'q' ? 2 : 3.5) : 0) +
    (features.castling ? 3 : 0) +
    (features.enPassant ? 3 : 0) +
    (features.discovered ? 3 : 0) +
    (features.doubleCheck ? 1 : 0) +
    (features.inCheck ? 1 : 0) +
    (features.contested ? 1.5 : 0) +
    (features.distance >= 5 ? 0.8 : 0) +
    features.pieces / 10
  );
}
