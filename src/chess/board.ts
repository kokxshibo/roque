import type { Color, PieceSymbol, Square } from 'chess.js';

export interface PlacedPiece {
  color: Color;
  type: PieceSymbol;
  square: Square;
}

export interface Coords {
  col: number;
  row: number;
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/** Lit le placement des pièces d'une FEN, sans passer par un moteur de règles. */
export function parsePieces(fen: string): PlacedPiece[] {
  const pieces: PlacedPiece[] = [];
  const ranks = (fen.split(' ')[0] ?? '').split('/');
  ranks.forEach((rank, row) => {
    let col = 0;
    for (const char of rank) {
      const gap = Number(char);
      if (gap) {
        col += gap;
        continue;
      }
      const type = char.toLowerCase() as PieceSymbol;
      pieces.push({ color: char === type ? 'b' : 'w', type, square: toSquare({ col, row }, 'w')! });
      col += 1;
    }
  });
  return pieces;
}

export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/** Position d'une case à l'écran : colonne et ligne depuis le coin haut gauche. */
export function toCoords(square: Square, orientation: Color): Coords {
  const col = square.charCodeAt(0) - 97;
  const row = 8 - Number(square[1]);
  return orientation === 'w' ? { col, row } : { col: 7 - col, row: 7 - row };
}

export function toSquare({ col, row }: Coords, orientation: Color): Square | null {
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 8 - row : row + 1;
  return `${FILES[file]}${rank}` as Square;
}

/** Avantage matériel des blancs, en pions. */
export function materialBalance(fen: string): number {
  return parsePieces(fen).reduce(
    (sum, { color, type }) => sum + (color === 'w' ? PIECE_VALUES[type] : -PIECE_VALUES[type]),
    0,
  );
}

export const byValue = (a: PieceSymbol, b: PieceSymbol): number =>
  PIECE_VALUES[a] - PIECE_VALUES[b] || a.localeCompare(b);
