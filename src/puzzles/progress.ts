import { TIERS, type Tier } from './mate';

/** Trouvé du premier coup, ou après une erreur, un indice ou la solution. */
export type PuzzleResult = 'first-try' | 'helped';

export interface PuzzleProgress {
  tier: Tier;
  results: Record<string, PuzzleResult>;
  streak: number;
  best: number;
}

const KEY = 'roque:puzzles';
const EMPTY: PuzzleProgress = { tier: 'facile', results: {}, streak: 0, best: 0 };

export function loadProgress(): PuzzleProgress {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PuzzleProgress> | null;
    if (!saved) return EMPTY;
    return {
      tier: TIERS.includes(saved.tier as Tier) ? (saved.tier as Tier) : 'facile',
      results: saved.results && typeof saved.results === 'object' ? saved.results : {},
      streak: Number(saved.streak) || 0,
      best: Number(saved.best) || 0,
    };
  } catch {
    return EMPTY;
  }
}

export function saveProgress(progress: PuzzleProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    /* Sans stockage, la progression ne survit simplement pas à la page. */
  }
}

/** Enregistre un problème terminé ; seul le premier passage compte. */
export function recordResult(progress: PuzzleProgress, id: string, result: PuzzleResult): PuzzleProgress {
  if (progress.results[id]) return progress;
  const streak = result === 'first-try' ? progress.streak + 1 : 0;
  return { ...progress, results: { ...progress.results, [id]: result }, streak, best: Math.max(progress.best, streak) };
}

/** Efface les résultats d'un palier, pour le refaire. */
export function resetTier(progress: PuzzleProgress, ids: readonly string[]): PuzzleProgress {
  const results = { ...progress.results };
  for (const id of ids) delete results[id];
  return { ...progress, results };
}
