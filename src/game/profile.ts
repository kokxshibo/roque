import type { Color } from 'chess.js';
import type { BotStyle } from '../engine/personality';

/** Une partie contre un bot, telle qu'elle compte pour l'Elo estimé. */
export interface RatedGame {
  id: string;
  at: number;
  /** Niveau du bot. */
  elo: number;
  style: BotStyle;
  color: Color;
  /** 1 victoire, 0,5 nulle, 0 défaite. */
  score: 0 | 0.5 | 1;
  before: number;
  after: number;
  opening: string | null;
  plies: number;
  /** Précision du joueur, si la partie a eu son bilan. */
  accuracy?: number;
}

export interface Profile {
  rating: number;
  games: RatedGame[];
  /** Succès débloqués, avec leur date. */
  achievements: Record<string, number>;
  counters: { reviews: number; localGames: number; analyses: number; shares: number };
  /** Parties dont le bilan a déjà été compté. */
  reviewed: string[];
}

export const START_RATING = 800;
/** En dessous, l'Elo est encore une estimation grossière. */
export const PROVISIONAL_GAMES = 5;
const MAX_GAMES = 1000;

export const emptyProfile = (): Profile => ({
  rating: START_RATING,
  games: [],
  achievements: {},
  counters: { reviews: 0, localGames: 0, analyses: 0, shares: 0 },
  reviewed: [],
});

/** Score attendu contre un adversaire, selon la formule d'Elo. */
export const expectedScore = (rating: number, opponent: number): number => 1 / (1 + 10 ** ((opponent - rating) / 400));

/** Gros pas au début pour trouver vite son niveau, plus fins ensuite. */
export const kFactor = (played: number): number => (played < 10 ? 40 : played < 30 ? 28 : 20);

/** Ajoute une partie et met l'Elo à jour. */
export function rateGame(profile: Profile, game: Omit<RatedGame, 'before' | 'after'>): Profile {
  if (profile.games.some((rated) => rated.id === game.id)) return profile;
  const before = profile.rating;
  const after = Math.round(before + kFactor(profile.games.length) * (game.score - expectedScore(before, game.elo)));
  const games = [...profile.games, { ...game, before, after }].slice(-MAX_GAMES);
  return { ...profile, rating: after, games };
}

export interface ProfileStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  /** Bot le plus fort battu, en Elo. */
  bestWin: number | null;
  averageAccuracy: number | null;
  reviewedGames: number;
  openings: { name: string; played: number; score: number }[];
}

export function profileStats({ games }: Profile): ProfileStats {
  const accuracies = games.flatMap((game) => (game.accuracy === undefined ? [] : [game.accuracy]));
  const wins = games.filter((game) => game.score === 1);
  const byOpening = new Map<string, { played: number; points: number }>();
  for (const game of games) {
    if (!game.opening) continue;
    const entry = byOpening.get(game.opening) ?? { played: 0, points: 0 };
    byOpening.set(game.opening, { played: entry.played + 1, points: entry.points + game.score });
  }
  return {
    played: games.length,
    wins: wins.length,
    draws: games.filter((game) => game.score === 0.5).length,
    losses: games.filter((game) => game.score === 0).length,
    bestWin: wins.length ? Math.max(...wins.map((game) => game.elo)) : null,
    averageAccuracy: accuracies.length ? accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length : null,
    reviewedGames: accuracies.length,
    openings: [...byOpening.entries()]
      .map(([name, { played, points }]) => ({ name, played, score: points / played }))
      .sort((a, b) => b.played - a.played || b.score - a.score)
      .slice(0, 3),
  };
}
