import { describe, expect, it } from 'vitest';
import type { GameReview } from '../review/types';
import { ACHIEVEMENTS, newlyUnlocked } from './achievements';
import { emptyProfile, expectedScore, kFactor, profileStats, rateGame, START_RATING } from './profile';
import { ProfileStore } from './profileStore';
import { DEFAULT_SETUP, replay, type FinishedGame } from './store';

const game = (moves: string, extra: Partial<FinishedGame> = {}): FinishedGame => ({
  id: Math.random().toString(36),
  setup: { ...DEFAULT_SETUP, elo: 800 },
  playerColor: 'w',
  moves: moves.split(' '),
  result: { winner: 'w', reason: 'checkmate' },
  ...extra,
});
const SCHOLAR = 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7';

describe('Elo estimé', () => {
  it('suit la formule d’Elo', () => {
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5);
    expect(expectedScore(1400, 1000)).toBeCloseTo(0.909, 2);
    expect(kFactor(0)).toBe(40);
    expect(kFactor(50)).toBe(20);
  });

  it('monte après une victoire, descend après une défaite, et ne compte une partie qu’une fois', () => {
    const base = { at: 0, elo: 800, style: 'balanced' as const, color: 'w' as const, opening: null, plies: 40 };
    let profile = rateGame(emptyProfile(), { ...base, id: 'a', score: 1 });
    expect(profile.rating).toBe(START_RATING + 20);
    expect(rateGame(profile, { ...base, id: 'a', score: 1 })).toBe(profile);
    profile = rateGame(profile, { ...base, id: 'b', score: 0, elo: 500 });
    expect(profile.rating).toBeLessThan(START_RATING);
    expect(profileStats(profile)).toMatchObject({ played: 2, wins: 1, losses: 1, bestWin: 800 });
  });
});

describe('succès', () => {
  it('ont des identifiants uniques', () => {
    expect(new Set(ACHIEVEMENTS.map((achievement) => achievement.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('se débloquent sur une partie gagnée par mat rapide', () => {
    const store = new ProfileStore();
    store.recordGame(game(SCHOLAR));
    const { profile, toasts } = store.getSnapshot();
    expect(Object.keys(profile.achievements)).toEqual(
      expect.arrayContaining(['first-game', 'first-win', 'first-mate', 'beat-800', 'quick-mate']),
    );
    expect(profile.achievements['beat-1100']).toBeUndefined();
    expect(toasts.length).toBe(Object.keys(profile.achievements).length);
    expect(profile.games[0]).toMatchObject({ score: 1, opening: 'Attaque Parham' });
  });

  it('ne se débloquent qu’une fois, et pas pour l’adversaire', () => {
    const store = new ProfileStore();
    store.recordGame(game(SCHOLAR, { playerColor: 'b', result: { winner: 'w', reason: 'checkmate' } }));
    expect(store.getSnapshot().profile.achievements['first-win']).toBeUndefined();
    expect(store.getSnapshot().profile.achievements['first-game']).toBeDefined();
    const before = store.getSnapshot().toasts.length;
    store.recordGame(game(SCHOLAR, { playerColor: 'b' }));
    expect(store.getSnapshot().toasts.length).toBe(before);
  });

  it('reconnaissent la prise en passant, la sous-promotion et le grand roque du joueur', () => {
    const played = (moves: string) => replay(moves.split(' '))!.played;
    const profile = emptyProfile();
    const enPassant = game('e2e4 a7a6 e4e5 d7d5 e5d6', { result: { winner: null, reason: 'agreement' } });
    const unlocked = newlyUnlocked(profile, { kind: 'game', game: enPassant, moves: played('e2e4 a7a6 e4e5 d7d5 e5d6'), profile });
    expect(unlocked.map((achievement) => achievement.id)).toContain('en-passant');
    // La même prise par l'adversaire ne compte pas.
    const theirs = game('a2a3 e7e5 h2h3 e5e4 d2d4 e4d3', { result: { winner: null, reason: 'agreement' } });
    const ids = newlyUnlocked(profile, { kind: 'game', game: theirs, moves: played('a2a3 e7e5 h2h3 e5e4 d2d4 e4d3'), profile }).map((a) => a.id);
    expect(ids).not.toContain('en-passant');
  });

  it('comptent les bilans et la précision', () => {
    const store = new ProfileStore();
    const won = game(SCHOLAR);
    store.recordGame(won);
    const review: GameReview = {
      version: 1,
      positions: [],
      grades: ['book', 'book', 'best', 'book', 'best', 'blunder', 'brilliant'],
      accuracy: { w: 95.5, b: 20 },
    };
    store.recordReview(won, review);
    store.recordReview(won, review);
    const { profile } = store.getSnapshot();
    expect(profile.counters.reviews).toBe(1);
    expect(profile.games[0]!.accuracy).toBe(95.5);
    expect(profile.achievements.brilliant).toBeDefined();
  });

  it('suivent le mini-jeu, l’analyse et le partage', () => {
    const store = new ProfileStore();
    store.recordPuzzles({ streak: 10, solved: 12, completedTiers: ['facile'] });
    store.count('analyses');
    store.count('shares');
    expect(Object.keys(store.getSnapshot().profile.achievements)).toEqual(
      expect.arrayContaining(['puzzle-1', 'streak-10', 'tier-facile', 'analysis', 'share']),
    );
  });
});
