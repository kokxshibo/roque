import type { Color } from 'chess.js';

/** Évaluation du moteur : centipions, ou mat en n coups (négatif si on le subit). */
export type Score = { kind: 'cp'; value: number } | { kind: 'mate'; value: number };

/** Évaluation, ou partie déjà terminée sur l'échiquier. */
export type Verdict = Score | { kind: 'mated'; winner: Color } | { kind: 'drawn' };

/** Au-delà de dix pions d'avance, la partie est gagnée : creuser l'écart ne change plus rien. */
const CEILING = 1000;

/** Chances de gain des blancs (0 à 1) pour un verdict exprimé de leur point de vue. */
export function winChance(verdict: Verdict): number {
  return 1 / (1 + Math.exp(-0.00368208 * toCapped(verdict)));
}

function toCapped(verdict: Verdict): number {
  switch (verdict.kind) {
    case 'cp':
      return Math.max(-CEILING, Math.min(CEILING, verdict.value));
    case 'mate':
      return verdict.value > 0 ? CEILING : -CEILING;
    case 'mated':
      return verdict.winner === 'w' ? CEILING : -CEILING;
    case 'drawn':
      return 0;
  }
}

/** Passe du point de vue du camp `color` à celui des blancs, et inversement. */
export const orient = (score: Score, color: Color): Score =>
  color === 'w' ? score : { kind: score.kind, value: score.value === 0 ? 0 : -score.value };

/** `+1,2`, `−0,4`, `M5`, `−M5`. Le signe suit l'usage : positif, les blancs sont mieux. */
export function formatVerdict(verdict: Verdict): string {
  if (verdict.kind === 'mated') return 'Mat';
  if (verdict.kind === 'drawn') return 'Nulle';
  if (verdict.kind === 'mate') return `${verdict.value < 0 ? '−' : ''}M${Math.abs(verdict.value)}`;
  const pawns = (Math.abs(verdict.value) / 100).toFixed(1).replace('.', ',');
  if (pawns === '0,0') return pawns;
  return `${verdict.value > 0 ? '+' : '−'}${pawns}`;
}
