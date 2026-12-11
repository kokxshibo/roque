import type { PieceSymbol } from 'chess.js';

export const MIN_ELO = 250;
export const MAX_ELO = 3200;
export const ELO_STEP = 50;
export const DEFAULT_ELO = 800;

/** En dessous, Stockfish ne sait pas se brider seul : on s'en charge. */
const STOCKFISH_MIN_ELO = 1320;
const STOCKFISH_MAX_ELO = 3190;

export type Strength =
  /** Recherche courte sur tous les coups, puis choix bruité : erreurs crédibles de débutant. */
  | { kind: 'fallible'; depth: number; noise: number }
  /** Bridage calibré de Stockfish. */
  | { kind: 'limited'; elo: number; movetime: number }
  | { kind: 'full'; movetime: number };

const FALLIBLE_DEPTH = 3;

/**
 * Échelle, en centipions, de l'erreur d'appréciation sur chaque coup. Valeurs mesurées
 * par des matchs entre niveaux, ancrés sur Stockfish bridé : voir scripts/calibrate.mjs.
 */
const NOISE_BY_ELO: readonly (readonly [elo: number, noise: number])[] = [
  [250, 275],
  [400, 221],
  [600, 181],
  [800, 153],
  [1000, 127],
  [1150, 106],
  [STOCKFISH_MIN_ELO, 86],
];

function noiseFor(elo: number): number {
  const next = NOISE_BY_ELO.findIndex(([level]) => level >= elo);
  const [highElo, highNoise] = NOISE_BY_ELO[next]!;
  const [lowElo, lowNoise] = NOISE_BY_ELO[Math.max(next - 1, 0)]!;
  if (highElo === lowElo) return highNoise;
  return lowNoise + ((highNoise - lowNoise) * (elo - lowElo)) / (highElo - lowElo);
}

export function strengthFor(elo: number): Strength {
  if (elo > STOCKFISH_MAX_ELO) return { kind: 'full', movetime: 1500 };
  if (elo >= STOCKFISH_MIN_ELO) {
    const progress = (elo - STOCKFISH_MIN_ELO) / (STOCKFISH_MAX_ELO - STOCKFISH_MIN_ELO);
    return { kind: 'limited', elo, movetime: 250 + 1000 * progress };
  }
  return { kind: 'fallible', depth: FALLIBLE_DEPTH, noise: noiseFor(elo) };
}

export interface Opponent {
  name: string;
  elo: number;
  piece: PieceSymbol;
  /** Teinte de l'avatar, en degrés. */
  hue: number;
  description: string;
}

export const OPPONENTS: readonly [Opponent, ...Opponent[]] = [
  { name: 'Lucie', elo: 250, piece: 'p', hue: 145, description: 'Vient d’apprendre comment bougent les pièces.' },
  { name: 'Hugo', elo: 500, piece: 'p', hue: 180, description: 'Voit les prises faciles, oublie souvent de se défendre.' },
  { name: 'Nadia', elo: 800, piece: 'n', hue: 215, description: 'Connaît les bases, laisse encore traîner des pièces.' },
  { name: 'Basile', elo: 1100, piece: 'n', hue: 250, description: 'Joueur du dimanche, solide quand la partie est calme.' },
  { name: 'Inès', elo: 1400, piece: 'b', hue: 285, description: 'Joue en club et punit les erreurs grossières.' },
  { name: 'Victor', elo: 1700, piece: 'b', hue: 320, description: 'Calcule juste et sait conclure une partie gagnée.' },
  { name: 'Salomé', elo: 2000, piece: 'r', hue: 355, description: 'Niveau expert : elle fait très peu de cadeaux.' },
  { name: 'Anton', elo: 2500, piece: 'q', hue: 30, description: 'Niveau grand maître. Chaque imprécision se paie.' },
  { name: 'Stockfish', elo: MAX_ELO, piece: 'k', hue: 80, description: 'Le moteur sans aucune limite. Bonne chance.' },
];

/** Adversaire dont le niveau de départ est le plus proche en dessous de l'Elo choisi. */
export const opponentFor = (elo: number): Opponent =>
  OPPONENTS.findLast((opponent) => opponent.elo <= elo) ?? OPPONENTS[0];
