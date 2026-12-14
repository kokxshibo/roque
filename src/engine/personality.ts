import type { Chess, PieceSymbol, Square } from 'chess.js';

/** Façon de jouer d'un bot, indépendante de son niveau. */
export type BotStyle = 'balanced' | 'attacking' | 'solid';

export const BOT_STYLES: readonly { value: BotStyle; label: string; description: string }[] = [
  { value: 'balanced', label: 'Équilibré', description: 'Joue les coups les plus naturels, sans parti pris.' },
  { value: 'attacking', label: 'Attaquant', description: 'Adore les gambits, les échecs et les attaques sur le roi.' },
  { value: 'solid', label: 'Défenseur', description: 'Solide et prudent : il échange volontiers et aime la nulle.' },
];

/**
 * Avantage (en centipions, de son point de vue) jusqu'auquel le bot accepte une nulle.
 * Le défenseur l'accepte volontiers, l'attaquant seulement s'il est en difficulté.
 */
export const DRAW_TOLERANCE: Record<BotStyle, number> = { balanced: 25, solid: 80, attacking: -60 };

const VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function distance(a: Square, b: Square): number {
  return Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])));
}

/** Case du roi et cases voisines. */
function kingZone(king: Square): Square[] {
  const zone: Square[] = [];
  for (let file = -1; file <= 1; file++) {
    for (let rank = -1; rank <= 1; rank++) {
      const f = king.charCodeAt(0) + file;
      const r = Number(king[1]) + rank;
      if (f >= 97 && f <= 104 && r >= 1 && r <= 8) zone.push(`${String.fromCharCode(f)}${r}` as Square);
    }
  }
  return zone;
}

/**
 * Préférence de style pour un coup, en centipions : l'attaquant aime donner échec et approcher
 * le roi adverse, le défenseur aime roquer, échanger et garder ses pions devant son roi.
 * La valeur reste petite devant l'évaluation : le style départage, il ne fait pas gaffer.
 */
export function styleBonus(style: BotStyle, chess: Chess, uci: string): number {
  if (style === 'balanced') return 0;
  const move = chess.move(uci);
  try {
    const enemyKing = chess.findPiece({ type: 'k', color: chess.turn() })[0];
    const ownKing = chess.findPiece({ type: 'k', color: move.color })[0];
    const castling = move.isKingsideCastle() || move.isQueensideCastle();
    if (style === 'attacking') {
      let bonus = chess.isCheck() ? 40 : 0;
      if (move.captured) bonus += 10;
      // La pièce jouée vise une case autour du roi adverse.
      if (enemyKing && move.piece !== 'k' && kingZone(enemyKing).some((square) => chess.attackers(square, move.color).includes(move.to))) {
        bonus += 15;
      }
      return bonus;
    }
    let bonus = castling ? 40 : 0;
    // Échange à valeur égale : le défenseur simplifie volontiers.
    if (move.captured && VALUES[move.captured] === VALUES[move.piece]) bonus += 20;
    if (move.piece === 'k' && !castling) bonus -= 20;
    if (move.piece === 'p' && ownKing && distance(move.from, ownKing) <= 1) bonus -= 25;
    return bonus;
  } finally {
    chess.undo();
  }
}
