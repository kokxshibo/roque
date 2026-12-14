import type { Color, PieceSymbol, Square } from 'chess.js';
import type { GameResult } from '../chess/outcome';
import type { BotStyle } from '../engine/personality';

export interface TimeControl {
  /** Temps de départ, en ms. */
  initial: number;
  /** Ajout après chaque coup, en ms. */
  increment: number;
}

export type ColorChoice = Color | 'random';

/** Contre l'ordinateur, ou à deux sur le même écran. */
export type Opponent = 'bot' | 'human';

export interface GameSetup {
  opponent: Opponent;
  elo: number;
  style: BotStyle;
  color: ColorChoice;
  time: TimeControl | null;
  /** À deux : l'échiquier se tourne vers le camp qui doit jouer. */
  autoFlip: boolean;
}

export interface PlayedMove {
  san: string;
  /** Format UCI. */
  uci: string;
  from: Square;
  to: Square;
  color: Color;
  piece: PieceSymbol;
  captured: PieceSymbol | null;
  promotion: PieceSymbol | null;
  castling: boolean;
  enPassant: boolean;
  check: boolean;
  /** Position après le coup. */
  fen: string;
}

export interface ClockTimes {
  w: number;
  b: number;
}

export interface ClockState extends ClockTimes {
  /** Camp dont le temps s'écoule, et depuis quand (`Date.now()`). */
  running: Color | null;
  since: number;
}

export interface SquarePair {
  from: Square;
  to: Square;
}

export type Phase = 'setup' | 'playing' | 'over';

/** État complet d'une partie. Jamais muté : chaque changement produit un nouvel objet. */
export interface GameSnapshot {
  /** Identifiant de la partie, pour l'archiver et retrouver son bilan. */
  id: string;
  phase: Phase;
  setup: GameSetup;
  playerColor: Color;
  moves: readonly PlayedMove[];
  /** Nombre de coups visibles sur l'échiquier ; inférieur à `moves.length` en relecture. */
  viewPly: number;
  result: GameResult | null;
  clock: ClockState | null;
  premove: SquarePair | null;
  hint: SquarePair | null;
  botStatus: 'idle' | 'thinking' | 'failed';
  hintStatus: 'idle' | 'searching';
  drawOffer: 'available' | 'pending' | 'declined';
}
