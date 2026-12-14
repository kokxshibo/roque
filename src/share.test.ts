import { describe, expect, it } from 'vitest';
import { START_FEN } from './chess/board';
import { readShared, shareUrl } from './share';

describe('liens de partage', () => {
  const base = 'https://roque.example/';

  it('aller-retour pour un problème et pour une position', () => {
    const puzzle = shareUrl({ kind: 'puzzle', id: 'E12' }, base);
    expect(puzzle).toBe('https://roque.example/#probleme=E12');
    expect(readShared(new URL(puzzle).hash)).toEqual({ kind: 'puzzle', id: 'E12' });
    const position = shareUrl({ kind: 'position', fen: START_FEN }, base);
    expect(readShared(new URL(position).hash)).toEqual({ kind: 'position', fen: START_FEN });
  });

  it('ignore les liens invalides', () => {
    expect(readShared('#probleme=Z9')).toBeNull();
    expect(readShared('#position=' + encodeURIComponent('8/8/8/8/8/8/8/8 w - - 0 1'))).toBeNull();
    expect(readShared('#position=%E0%A4%A')).toBeNull();
    expect(readShared('#autre=1')).toBeNull();
    expect(readShared('')).toBeNull();
  });
});
