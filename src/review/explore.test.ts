import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { Score } from '../engine/score';
import { toPlayedMove } from '../game/store';
import type { PlayedMove } from '../game/types';
import { branchWith, explorationFen, pathKey, pathTo, playUci, reviewBranch, type Exploration } from './explore';
import { REVIEW_VERSION, type GameReview, type ReviewedPosition } from './types';

const playMoves = (sans: string): PlayedMove[] => {
  const chess = new Chess();
  return sans.split(' ').map((san) => toPlayedMove(chess.move(san), chess.isCheck()));
};
const cp = (value: number): Score => ({ kind: 'cp', value });
const position = (verdict: Score, ...choices: [string, Score][]): ReviewedPosition => ({
  verdict,
  choices: choices.map(([move, score]) => ({ moves: [move], verdict: score })),
});

// Partie : 1.e4 e5 2.Nf3, avec un bilan simplifié.
const game = playMoves('e4 e5 Nf3');
const review: GameReview = {
  version: REVIEW_VERSION,
  positions: [
    position(cp(30), ['e2e4', cp(30)]),
    position(cp(30), ['e7e5', cp(30)], ['c7c5', cp(35)]),
    position(cp(30), ['g1f3', cp(30)], ['f1c4', cp(20)]),
    position(cp(25), ['b8c6', cp(25)]),
  ],
  grades: ['book', 'book', 'book'],
  accuracy: { w: 100, b: 100 },
};

describe('variantes essayées', () => {
  it('joue un coup UCI et refuse un coup illégal', () => {
    expect(playUci(game[1]!.fen, 'g1f3')?.san).toBe('Nf3');
    expect(playUci(game[1]!.fen, 'e1e3')).toBeNull();
  });

  it('avance si le coup est déjà prévu, sinon remplace la suite', () => {
    const qh5 = playUci(game[1]!.fen, 'd1h5')!;
    let exploration: Exploration = { startPly: 2, moves: [qh5], step: 1 };
    const reply = playUci(qh5.fen, 'b8c6')!;
    exploration = branchWith(exploration, reply);
    expect(exploration.moves.map((move) => move.san)).toEqual(['Qh5', 'Nc6']);
    // Retour d'un coup, puis le même coup : on avance sans rien effacer.
    expect(branchWith({ ...exploration, step: 1 }, reply)).toEqual({ ...exploration, step: 2 });
    // Un autre coup remplace la suite.
    const other = playUci(qh5.fen, 'g7g6')!;
    expect(branchWith({ ...exploration, step: 1 }, other).moves.map((move) => move.san)).toEqual(['Qh5', 'g6']);
  });

  it('situe chaque position de la variante dans la partie', () => {
    const qh5 = playUci(game[1]!.fen, 'd1h5')!;
    const exploration: Exploration = { startPly: 2, moves: [qh5], step: 1 };
    expect(pathTo(game, exploration, 1)).toEqual(['e2e4', 'e7e5', 'd1h5']);
    expect(pathTo(game, exploration, 0)).toEqual(['e2e4', 'e7e5']);
    expect(explorationFen(game, exploration)).toBe(qh5.fen);
    expect(explorationFen(game, { ...exploration, step: 0 })).toBe(game[1]!.fen);
  });

  it('note les coups essayés avec la méthode du bilan, dès que leur analyse est prête', () => {
    const qh5 = playUci(game[1]!.fen, 'd1h5')!;
    const exploration: Exploration = { startPly: 2, moves: [qh5], step: 1 };
    const key = pathKey(pathTo(game, exploration, 1));

    const pending = reviewBranch(game, review, exploration, new Map());
    expect(pending.grades).toEqual([undefined]);

    // Dh5 vaut nettement moins que Cf3 : une imprécision.
    const analysed = new Map([[key, position(cp(-40), ['b8c6', cp(-40)])]]);
    const branch = reviewBranch(game, review, exploration, analysed);
    expect(branch.grades).toEqual(['inaccuracy']);
    expect(branch.moves.map((move) => move.san)).toEqual(['e4', 'e5', 'Qh5']);
    expect(branch.review.positions).toHaveLength(4);
    // Le bilan de la partie n'est jamais modifié.
    expect(review.positions[2]!.choices.map((choice) => choice.moves[0])).toEqual(['g1f3', 'f1c4']);
  });

  it('note aussi les coups essayés pour l’adversaire', () => {
    const bc4 = playUci(game[1]!.fen, 'f1c4')!;
    const qh4 = playUci(bc4.fen, 'd8h4')!;
    const exploration: Exploration = { startPly: 2, moves: [bc4, qh4], step: 2 };
    const analysed = new Map([
      [pathKey(pathTo(game, exploration, 1)), position(cp(20), ['g8f6', cp(20)], ['b8c6', cp(25)])],
      [pathKey(pathTo(game, exploration, 2)), position(cp(600), ['c4f7', cp(600)])],
    ]);
    const branch = reviewBranch(game, review, exploration, analysed);
    expect(branch.grades[0]).toBe('excellent');
    expect(branch.grades[1]).toBe('blunder');
  });
});
