import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { START_FEN } from '../chess/board';
import { formatVerdict, winChance, type Score } from '../engine/score';
import type { SearchRequest, SearchResult } from '../engine/uci';
import { toPlayedMove } from '../game/store';
import type { PlayedMove } from '../game/types';
import { gameAccuracy, moveAccuracy } from './accuracy';
import { analyseGame, completeMate } from './analyse';
import { describeGain, explainMove } from './explain';
import { allowedMate, chanceLost, gradeMove, missedMate } from './grade';
import { lineVerdict, openLine } from './line';
import { findForcedMate } from './mate';
import { captureGain, findSacrifice, measureExchange } from './material';
import { countTheoryPlies, hashPosition } from './theory';
import type { ReviewedPosition, Variation } from './types';

const playMoves = (sans: string, fen = START_FEN): PlayedMove[] => {
  const chess = new Chess(fen);
  return sans.split(' ').map((san) => toPlayedMove(chess.move(san), chess.isCheck()));
};
const cp = (value: number): Score => ({ kind: 'cp', value });
const position = (verdict: ReviewedPosition['verdict'], ...choices: [string, Score][]): ReviewedPosition => ({
  verdict,
  choices: choices.map(([move, score]) => ({ moves: [move], verdict: score })),
});

describe('évaluation', () => {
  it('convertit en chances de gain, mats et dix pions d’avance confondus', () => {
    expect(winChance(cp(0))).toBeCloseTo(0.5);
    expect(winChance({ kind: 'mate', value: 3 })).toBeCloseTo(winChance(cp(5000)));
    expect(winChance({ kind: 'mated', winner: 'b' })).toBeLessThan(0.03);
    expect(formatVerdict(cp(-38))).toBe('−0,4');
    expect(formatVerdict({ kind: 'mate', value: -2 })).toBe('−M2');
  });
});

describe('matériel', () => {
  it('compte les reprises dans un échange', () => {
    // La tour prend un pion défendu par un pion : elle se fait reprendre.
    expect(captureGain(new Chess('4k3/8/3p4/4p3/8/8/8/4RK2 w - - 0 1'), 'e5')).toBe(0);
    expect(captureGain(new Chess('4k3/8/8/4p3/8/8/8/4RK2 w - - 0 1'), 'e5')).toBe(1);
    // La dame n'est pas protégée : le pion la prend.
    expect(captureGain(new Chess('4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1'), 'd5')).toBe(9);
  });

  it('reconnaît un vrai sacrifice, pas une pièce déjà perdue', () => {
    const [knight] = playMoves('Nxb5', 'r3kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10');
    expect(findSacrifice('r3kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10', knight!)).toBe('n');
    const [trade] = playMoves('Bxf6', 'r3kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10');
    expect(findSacrifice('r3kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10', trade!)).toBeNull();
  });

  it('dresse le bilan d’une variante au premier moment calme', () => {
    const fen = 'r3k3/8/8/8/8/8/8/R3K3 w Q - 0 1';
    expect(measureExchange(fen, ['a1a8', 'e8d7', 'a8a1'], 'w')).toMatchObject({ net: 5, won: ['r'] });
    // La variante s'arrête sur une prise : impossible de conclure.
    expect(measureExchange(fen, ['a1a8'], 'w')).toBeNull();
  });

  it('nomme correctement ce qui est gagné', () => {
    expect(describeGain({ won: ['r'], lost: ['n'], promoted: 0 })).toBe('la qualité');
    expect(describeGain({ won: ['b'], lost: [], promoted: 0 })).toBe('une pièce');
    expect(describeGain({ won: ['p', 'p'], lost: [], promoted: 0 })).toBe('deux pions');
    expect(describeGain({ won: ['q'], lost: ['r', 'p'], promoted: 0 })).toBe('la dame contre une tour et un pion');
  });
});

describe('notes', () => {
  const [e4] = playMoves('e4');
  const context = (before: ReviewedPosition, after: ReviewedPosition, extra = {}) =>
    gradeMove({ move: e4!, fenBefore: START_FEN, before, after, previous: null, inTheory: false, ...extra });

  it('applique les seuils de chances de gain perdues', () => {
    const before = position(cp(40), ['d2d4', cp(40)], ['g1f3', cp(30)]);
    expect(context(before, position(cp(20)))).toBe('excellent');
    expect(context(before, position(cp(-30)))).toBe('inaccuracy');
    expect(context(before, position(cp(-150)))).toBe('mistake');
    expect(context(before, position(cp(-400)))).toBe('blunder');
  });

  it('donne « meilleur » au premier choix, et « théorique » dans l’ouverture', () => {
    const before = position(cp(40), ['e2e4', cp(40)], ['d2d4', cp(35)]);
    expect(context(before, position(cp(10)))).toBe('best');
    expect(context(position(cp(40), ['d2d4', cp(40)]), position(cp(30)), { inTheory: true })).toBe('book');
  });

  it('repère le seul bon coup', () => {
    const before = position(cp(250), ['e2e4', cp(250)], ['d2d4', cp(-100)]);
    expect(context(before, position(cp(250)))).toBe('great');
  });

  it('sanctionne un mat manqué ou offert', () => {
    const mating = position({ kind: 'mate', value: 2 }, ['d2d4', { kind: 'mate', value: 2 }]);
    expect(missedMate(e4!, mating, position(cp(800)))).toBe(2);
    expect(context(mating, position(cp(800)))).toBe('miss');
    const quiet = position(cp(30), ['d2d4', cp(30)]);
    const mated = position({ kind: 'mate', value: -1 });
    expect(allowedMate(e4!, quiet, mated)).toBe(1);
    expect(context(quiet, mated)).toBe('blunder');
    // Même perdu d'avance, offrir un mat reste au moins une imprécision.
    expect(context(position(cp(-1200), ['d2d4', cp(-1200)]), mated)).toBe('inaccuracy');
  });

  it('ne compte aucune perte pour le premier choix du moteur', () => {
    expect(chanceLost(e4!, position(cp(50), ['e2e4', cp(50)]), position(cp(-300)))).toBe(0);
  });
});

describe('précision', () => {
  it('donne 100 à un coup qui ne perd rien et pénalise les gaffes', () => {
    expect(moveAccuracy(0.6, 0.6)).toBe(100);
    expect(moveAccuracy(0.6, 0.55)).toBeGreaterThan(75);
    expect(moveAccuracy(0.9, 0.2)).toBeLessThan(10);
  });

  it('calcule une précision par camp', () => {
    const accuracy = gameAccuracy([0.52, 0.53, 0.51, 0.5, 0.2, 0.22]);
    expect(accuracy.w).toBeLessThan(accuracy.b!);
    expect(gameAccuracy([0.5]).w).toBeNull();
  });
});

describe('mats', () => {
  it('trouve un mat forcé par une suite d’échecs, avec la défense la plus longue', async () => {
    expect(await findForcedMate('r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1', 3)).toEqual([
      'f6a6', 'f7f6', 'e5f6', 'g8g7', 'a6a8',
    ]);
    expect(await findForcedMate('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 2)).toEqual(['a1a8']);
    expect(await findForcedMate(START_FEN, 3)).toBeNull();
  });

  it('prolonge une variante de mat incomplète jusqu’au mat', async () => {
    // Le moteur annonce un mat en 3 mais n'en donne que le premier coup ; on lui redemande la suite.
    const fen = 'r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1';
    const requests: (readonly string[])[] = [];
    const engine = {
      search: async ({ moves = [] }: SearchRequest): Promise<SearchResult> => {
        requests.push(moves);
        const chess = new Chess(fen);
        for (const uci of moves) chess.move(uci);
        const defence = chess.turn() === 'b' ? chess.moves({ verbose: true })[0]!.lan : null;
        if (defence) chess.move(defence);
        const mate = (await findForcedMate(chess.fen(), 3))!;
        const pv = defence ? [defence, ...mate] : mate;
        return { bestMove: pv[0]!, lines: [{ move: pv[0]!, pv, score: { kind: 'mate', value: 2 }, depth: 10 }] };
      },
    };
    const line = await completeMate(engine, fen, [], { pv: ['f6a6'], score: { kind: 'mate', value: 3 } });
    expect(requests[0]).toEqual(['f6a6']);
    const chess = new Chess(fen);
    for (const uci of line.moves) chess.move(uci);
    expect(chess.isCheckmate()).toBe(true);
    expect(line.score).toEqual({ kind: 'mate', value: Math.ceil(line.moves.length / 2) });
  });

  it('rejoue une variante et fait décroître le mat à chaque coup', () => {
    const variation: Variation = { moves: ['f6a6', 'f7f6', 'e5f6', 'g8g7', 'a6a8'], verdict: { kind: 'mate', value: 3 } };
    const line = openLine('Mat en 3', [], 0, variation, 'r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1');
    expect(line.mates).toBe(true);
    expect(lineVerdict({ ...line, step: 2 })).toEqual({ kind: 'mate', value: 2 });
    expect(lineVerdict({ ...line, step: 5 })).toEqual({ kind: 'mated', winner: 'w' });
  });
});

describe('théorie', () => {
  it('reconnaît les positions connues, quel que soit l’ordre des coups', async () => {
    const fens = (sans: string) => playMoves(sans).map((move) => move.fen);
    expect(await countTheoryPlies(fens('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'))).toBe(10);
    // 2.Re2, le « Bongcloud », est bel et bien répertorié ; 2…Re7 ne l'est pas.
    expect(await countTheoryPlies(fens('e4 e5 Ke2 Ke7'))).toBe(3);
    expect(hashPosition(START_FEN)).toBe(hashPosition(START_FEN.replace(' 0 1', ' 5 9')));
  });
});

describe('analyse complète', () => {
  it('note et explique le mat du berger avec un moteur simulé', async () => {
    const moves = playMoves('e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#');
    const fens = [START_FEN, ...moves.map((move) => move.fen)];
    // Faux moteur : égalité partout, sauf le mat en 1 visible après Cf6.
    const engine = {
      search: async ({ moves: played = [] }: SearchRequest): Promise<SearchResult> => {
        const chess = new Chess();
        for (const uci of played) chess.move(uci);
        const legal = chess.moves({ verbose: true }).map((move) => move.lan);
        if (played.length === 6) {
          return { bestMove: 'h5f7', lines: [{ move: 'h5f7', pv: ['h5f7'], score: { kind: 'mate', value: 1 }, depth: 14 }] };
        }
        const lines = legal.slice(0, 3).map((move) => ({ move, pv: [move], score: cp(20), depth: 14 }));
        if (played.length === 5) lines.unshift({ move: 'g7g6', pv: ['g7g6'], score: cp(0), depth: 14 });
        return { bestMove: lines[0]!.move, lines: lines.slice(0, 3) };
      },
    };
    const review = await analyseGame(moves, [engine], { signal: new AbortController().signal });
    expect(review.positions).toHaveLength(fens.length);
    expect(review.positions[7]!.verdict).toEqual({ kind: 'mated', winner: 'w' });
    expect(review.grades[5]).toBe('blunder');
    expect(review.grades[6]).toBe('best');
    const explanation = explainMove({
      move: moves[5]!,
      fenBefore: fens[5]!,
      review,
      ply: 5,
      opening: null,
      speakers: { player: 'w', opponent: 'Nadia' },
    });
    expect(explanation.reason).toBe('Ce coup te permet de mater immédiatement avec Dxf7#.');
    // Partie à deux : on parle des blancs et des noirs, avec le bon accord.
    const neutral = explainMove({
      move: moves[5]!,
      fenBefore: fens[5]!,
      review,
      ply: 5,
      opening: null,
      speakers: { player: null, opponent: '' },
    });
    expect(neutral.reason).toBe('Ce coup permet aux blancs de mater immédiatement avec Dxf7#.');
    const missed = explainMove({
      move: moves[6]!,
      fenBefore: fens[6]!,
      review: { ...review, grades: [...review.grades.slice(0, 6), 'miss'] },
      ply: 6,
      opening: null,
      speakers: { player: 'b', opponent: 'Nadia' },
    });
    expect(missed.reason).toBe('Échec et mat.');
    expect(explanation.allowedMate?.moves).toBe(1);
    expect(review.accuracy.w).toBeGreaterThan(review.accuracy.b!);
  });
});
