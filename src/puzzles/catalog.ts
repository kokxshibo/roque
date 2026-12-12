import { TIERS, type Puzzle, type Tier } from './mate';

const INITIALS: Record<Tier, string> = { facile: 'F', moyen: 'M', difficile: 'D', expert: 'E' };

let catalog: Promise<Record<Tier, Puzzle[]>> | undefined;

/** Problèmes rangés par palier, du plus simple au plus dur ; chargés à la première ouverture du mini-jeu. */
export function loadPuzzles(): Promise<Record<Tier, Puzzle[]>> {
  catalog ??= import('./puzzle-data').then(({ default: data }) => {
    const byTier = Object.fromEntries(TIERS.map((tier) => [tier, [] as Puzzle[]])) as Record<Tier, Puzzle[]>;
    for (const [tier, moves, solution] of data) {
      const list = byTier[tier];
      list.push({ id: `${INITIALS[tier]}${list.length + 1}`, tier, moves: moves.split(' '), solution });
    }
    return byTier;
  });
  return catalog;
}

export const TIER_LABELS: Record<Tier, string> = {
  facile: 'Facile',
  moyen: 'Moyen',
  difficile: 'Difficile',
  expert: 'Expert',
};
