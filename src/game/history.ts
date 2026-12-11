import type { GameReview } from '../review/types';
import { REVIEW_VERSION } from '../review/types';
import type { FinishedGame } from './store';

export interface ArchivedGame extends FinishedGame {
  playedAt: number;
  review?: GameReview;
}

const KEY = 'roque:history';
const LIMIT = 30;
/** Une partie si courte ne mérite ni archive ni bilan. */
const MIN_PLIES = 2;

export function loadHistory(): ArchivedGame[] {
  try {
    const games = JSON.parse(localStorage.getItem(KEY) ?? '[]') as ArchivedGame[];
    return Array.isArray(games) ? games : [];
  } catch {
    return [];
  }
}

/** Enregistre la liste ; si la place manque, on sacrifie les bilans les plus anciens. */
function saveHistory(games: ArchivedGame[]): void {
  const list = games.slice(0, LIMIT);
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      return;
    } catch {
      const oldest = list.findLastIndex((game) => game.review);
      if (oldest === -1) return;
      list[oldest] = { ...list[oldest]!, review: undefined };
    }
  }
}

export function archiveGame(game: FinishedGame): void {
  if (game.moves.length < MIN_PLIES) return;
  const games = loadHistory();
  // Une partie rouverte depuis l'historique y figure déjà, avec son bilan.
  if (games.some((archived) => archived.id === game.id)) return;
  saveHistory([{ ...game, moves: [...game.moves], playedAt: Date.now() }, ...games]);
}

export function findReview(id: string): GameReview | null {
  const review = loadHistory().find((game) => game.id === id)?.review;
  return review?.version === REVIEW_VERSION ? review : null;
}

export function attachReview(id: string, review: GameReview): void {
  saveHistory(loadHistory().map((game) => (game.id === id ? { ...game, review } : game)));
}
