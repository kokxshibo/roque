import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { loadPuzzles } from './catalog';
import { difficulty, explainMiss, mateFeatures, matingMoves, setUpPuzzle, TIERS } from './mate';
import { loadProgress, recordResult, resetTier } from './progress';

describe('problèmes de mat en 1', { timeout: 120_000 }, async () => {
  const catalog = await loadPuzzles();
  const all = TIERS.flatMap((tier) => catalog[tier]);
  // Rejouer les coups depuis la position initiale échoue au moindre coup illégal : c'est la preuve
  // que chaque position est atteignable.
  const boards = new Map(all.map((puzzle) => [puzzle.id, setUpPuzzle(puzzle)]));

  it('comptent 100 problèmes par palier, moitié blancs, moitié noirs', () => {
    for (const tier of TIERS) {
      const puzzles = catalog[tier];
      expect(puzzles).toHaveLength(100);
      expect(puzzles.filter((puzzle) => boards.get(puzzle.id)!.turn === 'w')).toHaveLength(50);
    }
  });

  it('partent tous de la position initiale par des coups légaux, sans que la partie soit finie', () => {
    expect(boards.size).toBe(400);
    for (const puzzle of all) {
      expect(new Chess(boards.get(puzzle.id)!.fen).isGameOver(), puzzle.id).toBe(false);
    }
  });

  it('ont tous exactement un coup qui mate, et c’est la solution annoncée', () => {
    for (const puzzle of all) {
      expect(matingMoves(new Chess(boards.get(puzzle.id)!.fen)), puzzle.id).toEqual([puzzle.solution]);
    }
  });

  it('sont tous différents', () => {
    const positions = all.map((puzzle) => boards.get(puzzle.id)!.fen.split(' ').slice(0, 4).join(' '));
    expect(new Set(positions).size).toBe(all.length);
    expect(new Set(all.map((puzzle) => puzzle.id)).size).toBe(all.length);
  });

  it('se durcissent d’un palier à l’autre', () => {
    const scores = TIERS.map((tier) =>
      catalog[tier].map((puzzle) => difficulty(mateFeatures(boards.get(puzzle.id)!.fen, puzzle.solution))),
    );
    for (let i = 1; i < scores.length; i++) {
      expect(Math.min(...scores[i]!)).toBeGreaterThanOrEqual(Math.max(...scores[i - 1]!));
    }
  });
});

describe('explication d’un coup raté', () => {
  // Les blancs matent par Ta8# ; on examine les autres coups.
  const fen = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';

  it('repère un coup sans échec', () => {
    expect(explainMiss(fen, 'g2g3')).toBe('Ce coup ne donne pas échec.');
  });

  it('repère la prise de la pièce qui donne échec', () => {
    expect(explainMiss('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8')).toBe('Échec et mat.');
    expect(explainMiss('6k1/4bppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8')).toBe('La tour peut être prise : Fxd8.');
  });

  it('repère la fuite du roi', () => {
    expect(explainMiss('6k1/5pp1/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1a8')).toBe('Le roi s’échappe en h7.');
  });

  it('repère une interposition', () => {
    expect(explainMiss('6k1/4bppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1a8')).toMatch(/^L’échec peut être paré : F[df]8\.$/);
  });

  it('repère un pat', () => {
    expect(explainMiss('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'f1f7')).toContain('Pat');
  });
});

describe('progression', () => {
  it('compte la série de problèmes trouvés du premier coup', () => {
    let progress = loadProgress();
    progress = recordResult(progress, 'F1', 'first-try');
    progress = recordResult(progress, 'F2', 'first-try');
    expect(progress).toMatchObject({ streak: 2, best: 2 });
    progress = recordResult(progress, 'F3', 'helped');
    expect(progress).toMatchObject({ streak: 0, best: 2 });
    // Seul le premier passage compte.
    expect(recordResult(progress, 'F3', 'first-try')).toBe(progress);
    expect(resetTier(progress, ['F1', 'F2', 'F3']).results).toEqual({});
  });
});

describe('difficulté', () => {
  it('reconnaît un mat à la découverte, plus dur qu’un mat direct', () => {
    // Le cavalier libère la colonne h : c'est la tour qui mate.
    const discovered = mateFeatures('6rk/6p1/8/8/7N/8/8/4K2R w K - 0 1', 'h4f5');
    expect(discovered).toMatchObject({ discovered: true, piece: 'n', capture: false });
    const direct = mateFeatures('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8');
    expect(direct).toMatchObject({ discovered: false, piece: 'r', decoyChecks: 0 });
    expect(difficulty(discovered)).toBeGreaterThan(difficulty(direct));
  });

  it('reconnaît une promotion qui mate', () => {
    expect(mateFeatures('4k3/1P6/4K3/8/8/8/8/1R6 w - - 0 1', 'b7b8q')).toMatchObject({ promotion: 'q', piece: 'p' });
  });
});
