import { findOpening } from '../chess/openings';
import type { GameReview } from '../review/types';
import { newlyUnlocked, type Achievement, type AchievementEvent } from './achievements';
import { emptyProfile, rateGame, type Profile } from './profile';
import { replay, type FinishedGame } from './store';

const KEY = 'roque:profile';

export interface Toast {
  key: number;
  achievement: Achievement;
}

export interface ProfileState {
  profile: Profile;
  /** Succès qui viennent d'être débloqués, à annoncer. */
  toasts: readonly Toast[];
}

function load(): Profile {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Profile> | null;
    if (!saved) return emptyProfile();
    const empty = emptyProfile();
    return {
      rating: Number.isFinite(saved.rating) ? saved.rating! : empty.rating,
      games: Array.isArray(saved.games) ? saved.games : [],
      achievements: saved.achievements && typeof saved.achievements === 'object' ? saved.achievements : {},
      counters: { ...empty.counters, ...saved.counters },
      reviewed: Array.isArray(saved.reviewed) ? saved.reviewed : [],
    };
  } catch {
    return emptyProfile();
  }
}

/** Elo estimé, statistiques et succès du joueur, conservés dans le navigateur. */
export class ProfileStore {
  private state: ProfileState = { profile: load(), toasts: [] };
  private readonly listeners = new Set<() => void>();
  private nextKey = 1;

  getSnapshot = (): ProfileState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Une partie vient de se terminer : elle compte pour l'Elo (contre un bot) et les succès. */
  recordGame(game: FinishedGame): void {
    const replayed = replay(game.moves);
    if (!replayed || game.moves.length < 2) return;
    let profile = this.state.profile;
    if (game.setup.opponent === 'human') {
      profile = { ...profile, counters: { ...profile.counters, localGames: profile.counters.localGames + 1 } };
    } else {
      const score = !game.result.winner ? 0.5 : game.result.winner === game.playerColor ? 1 : 0;
      profile = rateGame(profile, {
        id: game.id,
        at: Date.now(),
        elo: game.setup.elo,
        style: game.setup.style ?? 'balanced',
        color: game.playerColor,
        score,
        opening: findOpening(replayed.played.map((move) => move.fen)),
        plies: game.moves.length,
      });
    }
    this.commit(profile, { kind: 'game', game, moves: replayed.played, profile });
  }

  /** Un bilan vient d'être ouvert : sa précision rejoint les statistiques, une seule fois par partie. */
  recordReview(game: FinishedGame, review: GameReview): void {
    const current = this.state.profile;
    if (current.reviewed.includes(game.id)) return;
    const accuracy = review.accuracy[game.playerColor];
    const profile: Profile = {
      ...current,
      counters: { ...current.counters, reviews: current.counters.reviews + 1 },
      reviewed: [...current.reviewed, game.id].slice(-500),
      games: current.games.map((rated) =>
        rated.id === game.id && accuracy !== null ? { ...rated, accuracy } : rated,
      ),
    };
    this.commit(profile, { kind: 'review', game, review, profile });
  }

  recordPuzzles(event: Omit<Extract<AchievementEvent, { kind: 'puzzles' }>, 'kind'>): void {
    this.commit(this.state.profile, { kind: 'puzzles', ...event });
  }

  /** Compte une utilisation de l'échiquier libre ou d'un lien de partage. */
  count(counter: 'analyses' | 'shares'): void {
    const current = this.state.profile;
    const profile = { ...current, counters: { ...current.counters, [counter]: current.counters[counter] + 1 } };
    this.commit(profile, { kind: 'counter', profile });
  }

  dismiss(key: number): void {
    this.set({ ...this.state, toasts: this.state.toasts.filter((toast) => toast.key !== key) });
  }

  private commit(profile: Profile, event: AchievementEvent): void {
    const unlocked = newlyUnlocked(profile, event);
    const now = Date.now();
    const next: Profile = unlocked.length
      ? { ...profile, achievements: { ...profile.achievements, ...Object.fromEntries(unlocked.map(({ id }) => [id, now])) } }
      : profile;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* Sans stockage, le profil ne survit pas à la page. */
    }
    const toasts = [...this.state.toasts, ...unlocked.map((achievement) => ({ key: this.nextKey++, achievement }))];
    this.set({ profile: next, toasts });
  }

  private set(state: ProfileState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
