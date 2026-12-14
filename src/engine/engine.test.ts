import { describe, expect, it, vi } from 'vitest';
import { pickFallibleMove, StockfishBot, thinkingTime, toCentipawns } from './bot';
import { MAX_ELO, MIN_ELO, OPPONENTS, opponentFor, strengthFor } from './levels';
import { isAbort, LineCollector, parseInfo, UciEngine, type EngineTransport, type Line } from './uci';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const OFF_BOOK = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';

describe('protocole UCI', () => {
  it('lit les lignes d’analyse et ignore les bornes provisoires', () => {
    expect(
      parseInfo('info depth 12 seldepth 14 multipv 2 score cp -31 nodes 12743 nps 184681 hashfull 4 time 69 pv e7e8q c7c5'),
    ).toEqual({ depth: 12, rank: 2, score: { kind: 'cp', value: -31 }, move: 'e7e8q', pv: ['e7e8q', 'c7c5'] });
    expect(parseInfo('info depth 3 seldepth 5 multipv 1 score mate -2 nodes 10 pv d8h4')).toMatchObject({
      score: { kind: 'mate', value: -2 },
    });
    expect(parseInfo('info depth 20 seldepth 37 multipv 1 score cp 31 lowerbound nodes 5 pv e2e4')).toBeNull();
    expect(parseInfo('info string hello')).toBeNull();
  });

  it('ne garde que la dernière profondeur complète d’une recherche interrompue', () => {
    const collector = new LineCollector();
    const line = (depth: number, rank: number, move: string) =>
      collector.add({ depth, rank, move, pv: [move], score: { kind: 'cp', value: 0 } });
    line(17, 1, 'h2h4');
    line(17, 2, 'f3e5');
    line(18, 1, 'f3e5');
    // Répétition envoyée par le moteur à l'arrêt, avec des rangs décalés.
    line(17, 2, 'h2h4');
    expect(collector.lines.map(({ move, depth }) => [move, depth])).toEqual([['h2h4', 17], ['f3e5', 17]]);
    line(18, 2, 'a2a4');
    expect(collector.lines.map(({ move }) => move)).toEqual(['f3e5', 'a2a4']);
  });

  function fakeEngine() {
    const sent: string[] = [];
    const transport: EngineTransport = {
      onmessage: null,
      onerror: null,
      terminate: vi.fn(),
      postMessage(message) {
        sent.push(message);
        if (message === 'uci') queueMicrotask(() => emit('uciok'));
        if (message === 'isready') queueMicrotask(() => emit('readyok'));
      },
    };
    const emit = (data: string) => transport.onmessage?.({ data });
    return { engine: new UciEngine(() => transport), sent, emit, transport };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('attend la fin d’une recherche annulée avant de lancer la suivante', async () => {
    const { engine, sent, emit } = fakeEngine();
    const controller = new AbortController();
    const first = engine.search({ moves: ['e2e4'], limit: { depth: 5 } }, controller.signal);
    const second = engine.search({ moves: ['d2d4'], limit: { depth: 5 } });
    const rejected = expect(first).rejects.toSatisfy(isAbort);
    await settle();
    controller.abort();
    expect(sent.at(-1)).toBe('stop');
    expect(sent).not.toContain('position startpos moves d2d4');
    emit('bestmove e7e5');
    await rejected;
    await settle();
    expect(sent).toContain('position startpos moves d2d4');
    emit('bestmove g8f6');
    expect((await second).bestMove).toBe('g8f6');
  });

  it('redémarre après une panne', async () => {
    const { engine, emit, transport } = fakeEngine();
    const broken = engine.search({ limit: { depth: 1 } });
    const rejected = expect(broken).rejects.toThrow('arrêté');
    await settle();
    transport.onerror?.({});
    await rejected;
    const next = engine.search({ limit: { depth: 1 } });
    await settle();
    emit('bestmove e2e4');
    expect((await next).bestMove).toBe('e2e4');
  });
});

describe('niveaux', () => {
  it('se durcissent sans à-coup sur toute l’échelle', () => {
    let previousNoise = Infinity;
    for (let elo = MIN_ELO; elo <= MAX_ELO; elo += 50) {
      const strength = strengthFor(elo);
      if (strength.kind === 'fallible') {
        expect(strength.noise).toBeLessThan(previousNoise);
        previousNoise = strength.noise;
      } else if (strength.kind === 'limited') {
        expect(strength.elo).toBe(elo);
      }
    }
    expect(strengthFor(MIN_ELO).kind).toBe('fallible');
    expect(strengthFor(1350).kind).toBe('limited');
    expect(strengthFor(MAX_ELO).kind).toBe('full');
  });

  it('associent chaque Elo à un adversaire', () => {
    expect(opponentFor(250).name).toBe(OPPONENTS[0].name);
    expect(opponentFor(1099).elo).toBe(800);
    expect(opponentFor(MAX_ELO).name).toBe('Stockfish');
  });
});

describe('choix du coup', () => {
  const lines: Line[] = [
    { move: 'a2a3', pv: ['a2a3'], score: { kind: 'cp', value: 300 }, depth: 3 },
    { move: 'b2b3', pv: ['b2b3'], score: { kind: 'cp', value: 0 }, depth: 3 },
    { move: 'c2c3', pv: ['c2c3'], score: { kind: 'mate', value: -1 }, depth: 3 },
  ];
  const rate = (noise: number, move: string) => {
    let hits = 0;
    for (let i = 0; i < 4000; i++) if (pickFallibleMove(lines, noise) === move) hits++;
    return hits / 4000;
  };

  it('se trompe d’autant plus que le niveau est bas', () => {
    expect(rate(250, 'a2a3')).toBeGreaterThan(0.65);
    expect(rate(250, 'a2a3')).toBeLessThan(0.9);
    expect(rate(60, 'a2a3')).toBeGreaterThan(0.97);
    expect(pickFallibleMove([], 100)).toBeNull();
  });

  it('ordonne les mats : plus vite pour gagner, plus tard pour perdre', () => {
    const mate = (value: number) => toCentipawns({ kind: 'mate', value });
    expect(mate(1)).toBeGreaterThan(mate(4));
    expect(mate(4)).toBeGreaterThan(toCentipawns({ kind: 'cp', value: 900 }));
    expect(mate(-5)).toBeGreaterThan(mate(-1));
  });

  it('transmet le bon bridage au moteur', async () => {
    const search = vi.fn(async () => ({ bestMove: 'e2e4', lines: [] }));
    const bot = new StockfishBot({ search }, () => 0.99);
    const request = { fen: OFF_BOOK, moves: ['e2e4'], clock: null };
    const { signal } = new AbortController();
    await bot.chooseMove({ ...request, elo: 1700 }, signal);
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ options: { UCI_LimitStrength: true, UCI_Elo: 1700, MultiPV: 1 } }),
      signal,
    );
    await bot.chooseMove({ ...request, elo: MAX_ELO }, signal);
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ options: { UCI_LimitStrength: false, MultiPV: 1 } }),
      signal,
    );
    await bot.chooseMove({ ...request, elo: 2500, clock: { remaining: 3000, increment: 0 } }, signal);
    expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ limit: { movetime: 100 } }), signal);
  });

  it('suit la théorie à haut niveau, pas chez les débutants', async () => {
    const search = vi.fn(async () => ({ bestMove: 'a2a3', lines: [] }));
    const bot = new StockfishBot({ search }, () => 0.5);
    const { signal } = new AbortController();
    await bot.chooseMove({ elo: 2000, fen: START, moves: [], clock: null }, signal);
    expect(search).not.toHaveBeenCalled();
    await bot.chooseMove({ elo: 300, fen: START, moves: [], clock: null }, signal);
    expect(search).toHaveBeenCalledOnce();
  });

  it('accélère quand la pendule presse', () => {
    expect(thinkingTime(null, 20, () => 1)).toBeGreaterThan(1000);
    expect(thinkingTime({ remaining: 4000, increment: 0 }, 20, () => 1)).toBe(100);
  });
});

describe('personnalités', () => {
  it('donnent au style un poids limité, dans le sens attendu', async () => {
    const { Chess } = await import('chess.js');
    const { styleBonus } = await import('./personality');
    // Après 1.e4 e5 2.Cf3 Cc6 3.Fc4 Cf6 : Cg5 menace f7, le petit roque met le roi à l'abri.
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    expect(styleBonus('attacking', new Chess(fen), 'f3g5')).toBeGreaterThan(styleBonus('attacking', new Chess(fen), 'e1g1'));
    expect(styleBonus('solid', new Chess(fen), 'e1g1')).toBeGreaterThan(styleBonus('solid', new Chess(fen), 'f3g5'));
    expect(styleBonus('balanced', new Chess(fen), 'e1g1')).toBe(0);
    // La position est rendue intacte.
    const chess = new Chess(fen);
    styleBonus('attacking', chess, 'c4f7');
    expect(chess.fen()).toBe(fen);
  });

  it('ne remplacent le coup choisi que par un coup presque aussi bon', async () => {
    const { preferStyle } = await import('./bot');
    const line = (move: string, value: number): Line => ({ move, pv: [move], score: { kind: 'cp', value }, depth: 10 });
    const lines = [line('a', 50), line('b', 40), line('c', 10)];
    const bias = (move: string) => ({ a: 0, b: 30, c: 60 })[move] ?? 0;
    expect(preferStyle(lines, 'a', bias)).toBe('b');
    expect(preferStyle(lines, 'x', bias)).toBe('x');
  });

  it('suivent leur répertoire d’ouvertures', async () => {
    const search = vi.fn(async () => ({ bestMove: 'a2a3', lines: [] }));
    const counts = { attacking: 0, solid: 0 };
    for (const style of ['attacking', 'solid'] as const) {
      let seed = 1;
      const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const bot = new StockfishBot({ search }, random);
      const afterE5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
      for (let i = 0; i < 200; i++) {
        const move = await bot.chooseMove({ elo: 2200, style, fen: afterE5, moves: ['e2e4', 'e7e5'], clock: null }, new AbortController().signal);
        if (move === 'f2f4') counts[style] += 1;
      }
    }
    // Le gambit du roi : fréquent chez l'attaquant, absent chez le défenseur.
    expect(counts.attacking).toBeGreaterThan(30);
    expect(counts.solid).toBe(0);
  });

  it('réagissent aux grands moments de la partie', async () => {
    const { reactionTo } = await import('./reactions');
    const { Chess } = await import('chess.js');
    const { toPlayedMove } = await import('../game/store');
    const chess = new Chess('4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1');
    const takesQueen = toPlayedMove(chess.move('Qxd5'), chess.isCheck());
    const context = { style: 'attacking' as const, botColor: 'b' as const, random: () => 0 };
    expect(reactionTo({ ...context, move: takesQueen, result: null })).toBe('Aïe, ma dame ! C’était… presque voulu.');
    expect(reactionTo({ ...context, move: null, result: null })).toBe('Prépare-toi, ça va chauffer !');
    expect(reactionTo({ ...context, move: takesQueen, result: { winner: 'w', reason: 'checkmate' } })).toBe(
      'Aïe… Bien joué, je n’ai rien vu venir.',
    );
    // Un coup tranquille ne déclenche rien.
    const quiet = toPlayedMove(new Chess().move('e4'), false);
    expect(reactionTo({ ...context, botColor: 'w', move: quiet, result: null })).toBeNull();
  });
});
