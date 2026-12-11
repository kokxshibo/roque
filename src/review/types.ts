import type { Verdict } from '../engine/score';

/** Notes possibles d'un coup, de la plus belle à la pire. */
export const GRADES = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
] as const;

export type Grade = (typeof GRADES)[number];

/** Suite proposée par le moteur. */
export interface Variation {
  /** Coups au format UCI. Une variante de mat va toujours jusqu'au mat. */
  moves: string[];
  /** Évaluation du point de vue des blancs. */
  verdict: Verdict;
}

export interface ReviewedPosition {
  /** Du point de vue des blancs. */
  verdict: Verdict;
  /** Meilleurs choix du camp au trait, le meilleur d'abord. Vide si la partie est finie. */
  choices: Variation[];
}

export interface GameReview {
  version: typeof REVIEW_VERSION;
  /** Une position de plus que de coups : `positions[i]` précède le coup `i`. */
  positions: ReviewedPosition[];
  grades: Grade[];
  /** Précision de 0 à 100 ; nulle si le camp n'a pas joué. */
  accuracy: { w: number | null; b: number | null };
}

/** À augmenter quand la méthode change : les bilans enregistrés sont alors recalculés. */
export const REVIEW_VERSION = 1;
