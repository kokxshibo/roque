import type { Square } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Analyst } from '../engine/analyst';
import type { BotPlayer, BotRequest } from '../engine/bot';
import type { Score } from '../engine/score';
import { formatClock, remaining } from './clock';
import { toPgn } from './pgn';
import { canOfferDraw, DEFAULT_SETUP, GameStore, isPlayerTurn, takebackPlies } from './store';
import type { GameSetup } from './types';

const BLITZ = { initial: 180_000, increment: 2_000 };

/** Bot qui récite une liste de coups, avec un délai de réflexion fixe. */
function setupGame(replies: string[], setup: Partial<GameSetup> = {}, score: Score | null = null) {
  const requests: BotRequest[] = [];
  const bot: BotPlayer = {
    chooseMove: async (request) => {
      requests.push(request);
      const reply = replies.shift();
      if (!reply) throw new Error('plus de coups');
      return reply;
    },
  };
  const analyst: Analyst = {
    evaluate: async () => undefined,
    suggest: async () => 'g1f3',
    assess: async () => score,
  };
  const store = new GameStore(
    { bot, analyst, thinkingTime: () => 500, random: () => 0.9 },
    { ...DEFAULT_SETUP, elo: 800, color: 'w', time: null, ...setup },
  );
  store.start();
  return { store, requests, game: () => store.getSnapshot() };
}

const play = (store: GameStore, uci: string) =>
  store.play(uci.slice(0, 2) as Square, uci.slice(2, 4) as Square);
const sans = (store: GameStore) => store.getSnapshot().moves.map((move) => move.san).join(' ');
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('tour de jeu', () => {
  it('fait répondre le bot après sa réflexion', async () => {
    const { store, requests, game } = setupGame(['e7e5']);
    expect(play(store, 'e2e4')).toBe(true);
    expect(game().botStatus).toBe('thinking');
    await tick(400);
    expect(sans(store)).toBe('e4');
    await tick(200);
    expect(sans(store)).toBe('e4 e5');
    expect(game().botStatus).toBe('idle');
    expect(requests[0]).toMatchObject({ elo: 800, moves: ['e2e4'], clock: null });
  });

  it('refuse un coup illégal ou joué hors de son tour', async () => {
    const { store } = setupGame(['e7e5']);
    expect(play(store, 'e2e5')).toBe(false);
    expect(play(store, 'e7e5')).toBe(false);
    play(store, 'e2e4');
    expect(play(store, 'd2d4')).toBe(false);
    expect(sans(store)).toBe('e4');
  });

  it('laisse le bot ouvrir quand le joueur a les noirs', async () => {
    const { store, game } = setupGame(['d2d4'], { color: 'random' });
    expect(game().playerColor).toBe('b');
    await tick(600);
    expect(sans(store)).toBe('d4');
  });

  it('termine la partie au mat', async () => {
    const { store, game } = setupGame(['e7e5', 'd8h4']);
    play(store, 'f2f3');
    await tick(600);
    play(store, 'g2g4');
    await tick(600);
    expect(game()).toMatchObject({ phase: 'over', result: { winner: 'b', reason: 'checkmate' } });
    expect(toPgn(game(), new Date(2026, 0, 5))).toContain('[Date "2026.01.05"]');
    expect(toPgn(game())).toContain('1. f3 e5 2. g4 Qh4# 0-1');
  });

  it('signale une panne du moteur et permet de le relancer', async () => {
    const silence = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const replies: string[] = [];
    const { store, game } = setupGame(replies);
    play(store, 'e2e4');
    await tick(600);
    expect(game().botStatus).toBe('failed');
    replies.push('e7e5');
    store.retryBot();
    await tick(600);
    expect(sans(store)).toBe('e4 e5');
    silence.mockRestore();
  });
});

describe('premove', () => {
  it('part dès que le bot a joué', async () => {
    const { store, game } = setupGame(['e7e5', 'b8c6']);
    play(store, 'e2e4');
    store.setPremove('g1', 'f3');
    await tick(1000);
    expect(sans(store)).toBe('e4 e5 Nf3');
    expect(game().premove).toBeNull();
  });

  it('est abandonné s’il est devenu illégal', async () => {
    const { store, game } = setupGame(['d7d5']);
    play(store, 'e2e4');
    store.setPremove('d1', 'd3');
    await tick(1500);
    expect(sans(store)).toBe('e4 d5');
    expect(game().premove).toBeNull();
  });
});

describe('reprise de coup', () => {
  it('retire le coup du joueur et la réponse du bot', async () => {
    const { store, game } = setupGame(['e7e5', 'c7c5']);
    play(store, 'e2e4');
    await tick(600);
    store.takeback();
    expect(sans(store)).toBe('');
    expect(takebackPlies(game())).toBe(0);
    play(store, 'd2d4');
    await tick(600);
    expect(sans(store)).toBe('d4 c5');
  });

  it('annule la réflexion en cours : le bot ne joue pas sur l’ancienne position', async () => {
    const { store, game } = setupGame(['e7e5']);
    play(store, 'e2e4');
    await tick(100);
    store.takeback();
    await tick(2000);
    expect(sans(store)).toBe('');
    expect(game().botStatus).toBe('idle');
  });

  it('rend le temps consommé', async () => {
    const { store, game } = setupGame(['e7e5', 'b8c6', 'f8c5'], { time: BLITZ });
    play(store, 'e2e4');
    await tick(600);
    await tick(10_000);
    play(store, 'g1f3');
    await tick(600);
    expect(game().clock!.w).toBeLessThan(BLITZ.initial - 7_000);
    store.takeback();
    expect(game().clock!.w).toBeLessThan(BLITZ.initial);
    await tick(0);
    expect(sans(store)).toBe('e4 e5');
    expect(game().clock!.running).toBe('w');
  });
});

describe('pendule', () => {
  it('ne démarre qu’après le premier coup de chacun, puis ajoute l’incrément', async () => {
    const { store, game } = setupGame(['e7e5', 'b8c6'], { time: BLITZ });
    await tick(60_000);
    play(store, 'e2e4');
    await tick(600);
    expect(game().clock).toMatchObject({ w: BLITZ.initial, b: BLITZ.initial, running: 'w' });
    await tick(5_000);
    play(store, 'g1f3');
    // 5 s de réflexion, moins les 100 ms déjà écoulées avant l'attente, plus 2 s d'incrément.
    expect(game().clock!.w).toBe(BLITZ.initial - 5_100 + 2_000);
    expect(game().clock!.running).toBe('b');
  });

  it('fait perdre au temps', async () => {
    const { store, game } = setupGame(['e7e5'], { time: BLITZ });
    play(store, 'e2e4');
    await tick(600);
    await tick(BLITZ.initial);
    expect(game()).toMatchObject({ phase: 'over', result: { winner: 'b', reason: 'timeout' } });
    expect(remaining(game().clock!, 'w', Date.now())).toBe(0);
  });

  it('s’affiche lisiblement', () => {
    expect(formatClock(180_000)).toBe('3:00');
    expect(formatClock(179_001)).toBe('3:00');
    expect(formatClock(3_725_000)).toBe('1:02:05');
    expect(formatClock(9_430)).toBe('0:09.4');
    expect(formatClock(0)).toBe('0:00.0');
  });
});

describe('nulle, abandon et indice', () => {
  const LINE = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8 h2h3 c6a5 b3c2 c7c5 d2d4 d8c7 b1d2 c5d4 c3d4 a5c6 d2b3 a6a5 c1e3 a5a4';
  const resume = (score: Score) => {
    const context = setupGame([], {}, score);
    const moves = LINE.split(' ');
    expect(
      context.store.restore({
        setup: { ...DEFAULT_SETUP, elo: 800 },
        playerColor: 'w',
        moves,
        times: moves.map(() => null),
        clock: null,
      }),
    ).toBe(true);
    return context;
  };

  it('le bot accepte la nulle quand il n’est pas mieux', async () => {
    const { store, game } = resume({ kind: 'cp', value: 30 });
    await store.offerDraw();
    expect(game().result).toEqual({ winner: null, reason: 'agreement' });
  });

  it('le bot la refuse quand il est mieux, et il faut attendre pour reproposer', async () => {
    const { store, game } = resume({ kind: 'cp', value: -200 });
    expect(canOfferDraw(game())).toBe(true);
    await store.offerDraw();
    expect(game()).toMatchObject({ phase: 'playing', drawOffer: 'declined' });
    expect(canOfferDraw(game())).toBe(false);
  });

  it('abandonner donne la victoire au bot', () => {
    const { store, game } = setupGame([]);
    store.resign();
    expect(game().result).toEqual({ winner: 'b', reason: 'resignation' });
    store.rematch();
    expect(game()).toMatchObject({ phase: 'playing', playerColor: 'b', moves: [], result: null });
  });

  it('l’indice montre un coup et disparaît une fois le coup joué', async () => {
    const { store, game } = setupGame(['e7e5']);
    await store.requestHint();
    expect(game().hint).toEqual({ from: 'g1', to: 'f3' });
    play(store, 'e2e4');
    expect(game().hint).toBeNull();
  });
});

describe('partie à deux sur le même écran', () => {
  const local = () => setupGame([], { opponent: 'human' });

  it('laisse jouer les deux camps, sans bot', async () => {
    const { store, requests, game } = local();
    expect(play(store, 'e2e4')).toBe(true);
    expect(isPlayerTurn(game())).toBe(true);
    expect(play(store, 'e7e5')).toBe(true);
    await tick(2000);
    expect(sans(store)).toBe('e4 e5');
    expect(requests).toHaveLength(0);
    expect(game().botStatus).toBe('idle');
  });

  it('annule un seul coup à la fois', () => {
    const { store, game } = local();
    play(store, 'e2e4');
    play(store, 'e7e5');
    expect(takebackPlies(game())).toBe(1);
    store.takeback();
    expect(sans(store)).toBe('e4');
  });

  it('fait abandonner le camp au trait et accepte la nulle d’un commun accord', async () => {
    const first = local();
    play(first.store, 'e2e4');
    first.store.resign();
    expect(first.game().result).toEqual({ winner: 'w', reason: 'resignation' });

    const second = local();
    play(second.store, 'e2e4');
    play(second.store, 'e7e5');
    expect(canOfferDraw(second.game())).toBe(true);
    await second.store.offerDraw();
    expect(second.game().result).toEqual({ winner: null, reason: 'agreement' });
  });

  it('garde les blancs en bas pour la revanche', () => {
    const { store, game } = local();
    store.resign();
    store.rematch();
    expect(game()).toMatchObject({ phase: 'playing', playerColor: 'w' });
  });
});

describe('anciennes sauvegardes', () => {
  it('complètent les réglages qui n’existaient pas encore', () => {
    const { store, game } = setupGame([]);
    const restored = store.restore({
      setup: { elo: 1100, color: 'w', time: null } as unknown as GameSetup,
      playerColor: 'w',
      moves: ['e2e4'],
      times: [null],
      clock: null,
    });
    expect(restored).toBe(true);
    expect(game().setup).toMatchObject({ elo: 1100, opponent: 'bot', style: 'balanced', autoFlip: false });
  });
});

describe('styles de jeu', () => {
  it('transmettent le style au bot', async () => {
    const { store, requests } = setupGame(['e7e5'], { style: 'attacking' });
    play(store, 'e2e4');
    await tick(600);
    expect(requests[0]).toMatchObject({ style: 'attacking' });
  });

  it('rendent le défenseur plus enclin à la nulle que l’attaquant', async () => {
    const offer = async (style: 'solid' | 'attacking') => {
      const context = setupGame([], { style }, { kind: 'cp', value: -60 });
      const moves = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8 h2h3 c6a5 b3c2 c7c5 d2d4 d8c7 b1d2 c5d4 c3d4 a5c6 d2b3 a6a5 c1e3 a5a4'.split(' ');
      context.store.restore({ setup: { ...DEFAULT_SETUP, style }, playerColor: 'w', moves, times: moves.map(() => null), clock: null });
      await context.store.offerDraw();
      return context.game().result?.reason ?? 'refusée';
    };
    // Les blancs (le joueur) ont 0,6 pion de moins : le bot noir est mieux de 0,6.
    expect(await offer('solid')).toBe('agreement');
    expect(await offer('attacking')).toBe('refusée');
  });
});

describe('sauvegarde', () => {
  it('reprend la partie à l’identique, pendule comprise', async () => {
    const first = setupGame(['e7e5', 'b8c6'], { time: BLITZ });
    play(first.store, 'e2e4');
    await tick(600);
    await tick(30_000);
    const saved = JSON.parse(JSON.stringify(first.store.save()));
    await tick(60_000);
    const second = setupGame(['b8c6']);
    expect(second.store.restore(saved)).toBe(true);
    expect(sans(second.store)).toBe('e4 e5');
    expect(second.game().clock!.w).toBe(BLITZ.initial - 30_100);
    play(second.store, 'g1f3');
    await tick(600);
    expect(sans(second.store)).toBe('e4 e5 Nf3 Nc6');
  });

  it('ignore une sauvegarde corrompue', () => {
    const { store } = setupGame([]);
    const saved = { ...store.save()!, moves: ['e2e4', 'e2e4'] };
    expect(store.restore(saved)).toBe(false);
  });
});
