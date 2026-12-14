import { Chess, type Color, type PieceSymbol, type Square, validateFen } from 'chess.js';
import { FILES, START_FEN } from '../chess/board';

export interface PlacedPiece {
  color: Color;
  type: PieceSymbol;
}

/** Position en cours d'édition : pièces, trait et droits de roque. */
export interface EditablePosition {
  board: ReadonlyMap<Square, PlacedPiece>;
  turn: Color;
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean };
}

export type CastlingRight = keyof EditablePosition['castling'];

const HOME: Record<CastlingRight, { king: Square; rook: Square; color: Color }> = {
  K: { king: 'e1', rook: 'h1', color: 'w' },
  Q: { king: 'e1', rook: 'a1', color: 'w' },
  k: { king: 'e8', rook: 'h8', color: 'b' },
  q: { king: 'e8', rook: 'a8', color: 'b' },
};

export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

export function fromFen(fen: string): EditablePosition {
  const chess = new Chess();
  chess.load(fen, { skipValidation: true });
  const board = new Map<Square, PlacedPiece>();
  for (const row of chess.board()) {
    for (const cell of row) if (cell) board.set(cell.square, { color: cell.color, type: cell.type });
  }
  const rights = fen.split(' ')[2] ?? '-';
  return {
    board,
    turn: chess.turn(),
    castling: { K: rights.includes('K'), Q: rights.includes('Q'), k: rights.includes('k'), q: rights.includes('q') },
  };
}

/** Un roque n'est possible que si le roi et la tour sont sur leurs cases de départ. */
export function canCastle(position: EditablePosition, right: CastlingRight): boolean {
  const { king, rook, color } = HOME[right];
  const k = position.board.get(king);
  const r = position.board.get(rook);
  return k?.type === 'k' && k.color === color && r?.type === 'r' && r.color === color;
}

export function toFen(position: EditablePosition): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let empty = 0;
    for (const file of FILES) {
      const piece = position.board.get(`${file}${rank}` as Square);
      if (!piece) {
        empty += 1;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      row += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
    }
    rows.push(row + (empty ? empty : ''));
  }
  const rights = (['K', 'Q', 'k', 'q'] as const)
    .filter((right) => position.castling[right] && canCastle(position, right))
    .join('');
  return `${rows.join('/')} ${position.turn} ${rights || '-'} - 0 1`;
}

/** Pourquoi une position ne peut pas exister, ou null si elle est jouable. */
export function positionProblem(fen: string): string | null {
  const position = fromFen(fen);
  const pieces = [...position.board.entries()];
  const count = (color: Color, type?: PieceSymbol) =>
    pieces.filter(([, piece]) => piece.color === color && (!type || piece.type === type)).length;
  if (count('w', 'k') !== 1 || count('b', 'k') !== 1) return 'Il faut exactement un roi blanc et un roi noir.';
  if (pieces.some(([square, piece]) => piece.type === 'p' && (square[1] === '1' || square[1] === '8'))) {
    return 'Un pion ne peut pas se trouver sur la première ou la dernière rangée.';
  }
  for (const color of ['w', 'b'] as const) {
    if (count(color, 'p') > 8) return `Les ${color === 'w' ? 'blancs' : 'noirs'} ont plus de huit pions.`;
    if (count(color) > 16) return `Les ${color === 'w' ? 'blancs' : 'noirs'} ont plus de seize pièces.`;
  }
  const chess = new Chess();
  chess.load(fen, { skipValidation: true });
  const waiting: Color = position.turn === 'w' ? 'b' : 'w';
  const king = chess.findPiece({ type: 'k', color: waiting })[0]!;
  if (chess.isAttacked(king, position.turn)) {
    return `Le roi ${waiting === 'w' ? 'blanc' : 'noir'} est en échec alors que ce n’est pas à lui de jouer.`;
  }
  const { ok, error } = validateFen(fen);
  return ok ? null : (error ?? 'Position invalide.');
}

export const startPosition = (): EditablePosition => fromFen(START_FEN);
