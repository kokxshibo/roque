import { describe, expect, it } from 'vitest';
import { START_FEN } from '../chess/board';
import { canCastle, EMPTY_FEN, fromFen, positionProblem, toFen } from './position';

describe('éditeur de position', () => {
  it('relit et réécrit une FEN', () => {
    expect(toFen(fromFen(START_FEN))).toBe(START_FEN);
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R b Kq - 0 1';
    expect(toFen(fromFen(fen))).toBe(fen);
  });

  it('retire un droit de roque impossible', () => {
    const position = fromFen('r3k3/8/8/8/8/8/8/4K2R w KQkq - 0 1');
    expect(canCastle(position, 'K')).toBe(true);
    expect(canCastle(position, 'Q')).toBe(false);
    expect(toFen(position)).toBe('r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1');
  });

  it('refuse les positions impossibles, avec la raison', () => {
    expect(positionProblem(START_FEN)).toBeNull();
    expect(positionProblem(EMPTY_FEN)).toBe('Il faut exactement un roi blanc et un roi noir.');
    expect(positionProblem('4k3/8/8/8/8/8/8/P3K3 w - - 0 1')).toContain('pion');
    expect(positionProblem('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1')).toBeNull();
    // Les noirs sont en échec, mais c'est aux blancs de jouer.
    expect(positionProblem('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')).toBe(
      'Le roi noir est en échec alors que ce n’est pas à lui de jouer.',
    );
    expect(positionProblem('3k4/8/8/8/8/8/PPPPPPPP/PPPPK3 w - - 0 1')).toContain('pion');
  });
});
