import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { opposite, parsePieces, PIECE_VALUES } from '../chess/board';

/**
 * Gain matériel du camp au trait s'il prend sur `square`, en comptant les reprises.
 * Chaque camp prend avec sa pièce la moins chère et s'arrête dès que l'échange devient perdant.
 */
export function captureGain(chess: Chess, square: Square): number {
  const target = chess.get(square);
  if (!target || target.color === chess.turn()) return 0;
  const [cheapest] = chess
    .moves({ verbose: true })
    .filter((move) => move.to === square)
    // Le roi ne prend qu'en dernier : c'est un coup légal seulement si la case n'est plus défendue.
    .sort((a, b) => attackerValue(a.piece) - attackerValue(b.piece));
  if (!cheapest) return 0;
  chess.move(cheapest);
  const gain = PIECE_VALUES[target.type] - captureGain(chess, square);
  chess.undo();
  return Math.max(gain, 0);
}

const attackerValue = (type: PieceSymbol) => (type === 'k' ? 100 : PIECE_VALUES[type]);

/** Même position, mais avec le trait à l'adversaire. Impossible si le camp au trait est en échec. */
function passTurn(fen: string): Chess | null {
  if (new Chess(fen).isCheck()) return null;
  const fields = fen.split(' ');
  fields[1] = fields[1] === 'w' ? 'b' : 'w';
  fields[3] = '-';
  return new Chess(fields.join(' '));
}

/** Perte minimale en points : une pièce contre deux pions compte comme un sacrifice. */
const MIN_SACRIFICE = 1;

/**
 * Pièce (jamais un pion) que ce coup offre vraiment : l'adversaire peut la prendre avec
 * profit, elle n'était pas déjà perdue avant, et le coup ne s'est pas payé d'avance.
 */
export function findSacrifice(
  fenBefore: string,
  move: { from: Square; to: Square; color: Color; captured: PieceSymbol | null; promotion: PieceSymbol | null; fen: string },
): PieceSymbol | null {
  if (move.promotion) return null;
  const after = new Chess(move.fen);
  if (after.isGameOver()) return null;
  const paid = move.captured ? PIECE_VALUES[move.captured] : 0;
  const before = passTurn(fenBefore);
  let offered: PieceSymbol | null = null;
  for (const { square, type, color } of parsePieces(move.fen)) {
    if (color !== move.color || type === 'p' || type === 'k') continue;
    const loss = captureGain(after, square);
    if (loss - paid < MIN_SACRIFICE) continue;
    // Déjà en prise avant le coup : la laisser ou la déplacer n'est pas un cadeau.
    const origin = square === move.to ? move.from : square;
    if (!before || captureGain(before, origin) >= MIN_SACRIFICE) continue;
    if (!offered || PIECE_VALUES[type] > PIECE_VALUES[offered]) offered = type;
  }
  return offered;
}

export interface Exchange {
  /** Bilan en points pour le camp observé. */
  net: number;
  /** Ce que chaque camp a pris de plus que l'autre, échanges équivalents retirés. */
  won: PieceSymbol[];
  lost: PieceSymbol[];
  /** Pions promus par le camp observé et par son adversaire. */
  promoted: number;
  conceded: number;
}

/** Au-delà, une prise relève trop de la spéculation pour être annoncée comme un fait. */
const HORIZON = 6;

/**
 * Bilan matériel d'une variante pour `side`, mesuré au dernier moment calme : juste avant
 * un coup qui n'est ni une prise, ni une promotion. Nul si la variante s'arrête en pleine bagarre.
 */
export function measureExchange(fen: string, moves: readonly string[], side: Color): Exchange | null {
  const chess = new Chess(fen);
  const taken: Record<Color, PieceSymbol[]> = { w: [], b: [] };
  const promotions: Record<Color, number> = { w: 0, b: 0 };
  let calm: Exchange | null = null;
  for (const [index, uci] of moves.entries()) {
    const mover = chess.turn();
    const wasCheck = chess.isCheck();
    const move = chess.move(uci);
    // Ni prise, ni promotion, ni échec donné ou subi : la position s'est calmée.
    const quiet = !move.captured && !move.promotion && !wasCheck && !chess.isCheck();
    if (quiet && index > 0) calm = balance(taken, promotions, side);
    if (index >= HORIZON) break;
    if (move.captured) taken[mover].push(move.captured);
    if (move.promotion) promotions[mover] += 1;
  }
  return calm;
}

function balance(
  taken: Record<Color, PieceSymbol[]>,
  promotions: Record<Color, number>,
  side: Color,
): Exchange {
  const won = [...taken[side]];
  const lost = [...taken[opposite(side)]];
  // On retire les échanges : d'abord à l'identique, puis fou contre cavalier.
  for (const matches of [(a: PieceSymbol, b: PieceSymbol) => a === b, sameWorth]) {
    for (let i = won.length - 1; i >= 0; i--) {
      const j = lost.findIndex((type) => matches(won[i]!, type));
      if (j === -1) continue;
      won.splice(i, 1);
      lost.splice(j, 1);
    }
  }
  const worth = (types: PieceSymbol[]) => types.reduce((sum, type) => sum + PIECE_VALUES[type], 0);
  const promoted = promotions[side];
  const conceded = promotions[opposite(side)];
  return { net: worth(won) - worth(lost) + 8 * (promoted - conceded), won, lost, promoted, conceded };
}

const sameWorth = (a: PieceSymbol, b: PieceSymbol) => PIECE_VALUES[a] === PIECE_VALUES[b];
