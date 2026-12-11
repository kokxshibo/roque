import { Chess, type Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { materialBalance, parsePieces, START_FEN, toCoords, toSquare } from './board';
import { frenchSan, speakMove, splitSan } from './notation';
import { bookMoves, findOpening } from './openings';
import { detectResult, hasMatingMaterial, resolveTimeout } from './outcome';
import { premoveTargets } from './premove';
import { createBoard, reconcile } from './tracking';

const play = (moves: string, fen?: string) => {
  const chess = new Chess(fen);
  for (const move of moves.split(' ').filter(Boolean)) chess.move(move);
  return chess;
};
const destinations = (chess: Chess, square: Square) =>
  chess.moves({ square, verbose: true }).map((move) => move.to).sort();

describe('règles', () => {
  // Nombre exact de suites légales, publié pour ces positions de référence : couvre
  // roques, prises en passant, promotions, clouages et échecs doubles.
  it.each([
    ['position initiale', START_FEN, 4, 197_281],
    ['« Kiwipete »', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97_862],
    ['finale avec prises en passant', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43_238],
    ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9_467],
    ['promotions et roque', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62_379],
  ])('perft : %s', { timeout: 60_000 }, (_, fen, depth, expected) => {
    expect(new Chess(fen).perft(depth)).toBe(expected);
  });

  describe('roque', () => {
    const castling = (fen: string) => destinations(new Chess(fen), 'e1').filter((to) => to === 'g1' || to === 'c1');

    it('permet le petit et le grand roque', () => {
      expect(castling('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')).toEqual(['c1', 'g1']);
    });
    it('déplace aussi la tour', () => {
      const chess = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
      chess.move({ from: 'e1', to: 'c1' });
      expect(chess.fen()).toBe('r3k2r/8/8/8/8/8/8/2KR3R b kq - 1 1');
    });
    it("l'interdit quand le roi est en échec", () => {
      expect(castling('4k3/8/8/8/4r3/8/8/R3K2R w KQ - 0 1')).toEqual([]);
    });
    it("l'interdit du côté où le roi traverserait une case attaquée", () => {
      expect(castling('4k3/8/8/8/5r2/8/8/R3K2R w KQ - 0 1')).toEqual(['c1']);
      expect(castling('4k3/8/8/8/3r4/8/8/R3K2R w KQ - 0 1')).toEqual(['g1']);
    });
    it('le permet si seule la tour est attaquée ou traverse une case attaquée', () => {
      expect(castling('4k3/8/8/8/1r5r/8/8/R3K2R w KQ - 0 1')).toEqual(['c1', 'g1']);
    });
    it("l'interdit si une pièce est entre le roi et la tour", () => {
      expect(castling('4k3/8/8/8/8/8/8/RN2K1NR w KQ - 0 1')).toEqual([]);
    });
    it("l'interdit définitivement une fois le roi déplacé", () => {
      const chess = play('Ke2 Ke7 Ke1 Ke8', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
      expect(destinations(chess, 'e1')).not.toContain('g1');
      expect(destinations(chess, 'e1')).not.toContain('c1');
    });
  });

  describe('prise en passant', () => {
    it('est possible juste après la poussée de deux cases, et retire le bon pion', () => {
      const chess = play('e4 a6 e5 d5');
      expect(destinations(chess, 'e5')).toEqual(['d6', 'e6']);
      chess.move('exd6');
      expect(chess.get('d5')).toBeUndefined();
      expect(chess.get('d6')).toEqual({ type: 'p', color: 'w' });
    });
    it('disparaît au coup suivant', () => {
      expect(destinations(play('e4 a6 e5 d5 h3 h6'), 'e5')).toEqual(['e6']);
    });
    it('est refusée si elle découvre le roi', () => {
      const chess = new Chess('4k3/8/8/K2pP2r/8/8/8/8 w - d6 0 1');
      expect(destinations(chess, 'e5')).toEqual(['e6']);
    });
  });
});

describe('fin de partie', () => {
  it.each([
    ['mat', play('f3 e5 g4 Qh4'), { winner: 'b', reason: 'checkmate' }],
    ['pat', new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), { winner: null, reason: 'stalemate' }],
    ['matériel insuffisant', new Chess('8/8/4k3/8/8/3BK3/8/8 w - - 0 1'), { winner: null, reason: 'insufficient' }],
    ['triple répétition', play('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'), { winner: null, reason: 'repetition' }],
    ['50 coups', play('Kd2', '4k3/8/8/8/8/8/8/R3K3 w - - 99 80'), { winner: null, reason: 'fifty-moves' }],
  ])('reconnaît : %s', (_, chess, expected) => {
    expect(detectResult(chess)).toEqual(expected);
  });

  it('laisse continuer une partie normale', () => {
    expect(detectResult(play('e4 e5'))).toBeNull();
  });

  it('au temps, donne la nulle si l’adversaire ne peut pas mater', () => {
    expect(resolveTimeout('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'b')).toEqual({ winner: 'w', reason: 'timeout' });
    expect(resolveTimeout('4k3/4q3/8/8/8/8/8/4K1N1 w - - 0 1', 'b').winner).toBeNull();
    expect(hasMatingMaterial('4k3/8/8/8/8/8/8/2B1K1N1 w - - 0 1', 'w')).toBe(true);
    expect(hasMatingMaterial('4k3/8/8/8/8/8/8/1N2K1N1 w - - 0 1', 'w')).toBe(false);
  });
});

describe('échiquier', () => {
  it('convertit les cases dans les deux orientations', () => {
    expect(toCoords('a8', 'w')).toEqual({ col: 0, row: 0 });
    expect(toCoords('a8', 'b')).toEqual({ col: 7, row: 7 });
    for (const orientation of ['w', 'b'] as const) {
      for (const { square } of parsePieces(START_FEN)) {
        expect(toSquare(toCoords(square, orientation), orientation)).toBe(square);
      }
    }
    expect(toSquare({ col: 8, row: 0 }, 'w')).toBeNull();
  });

  it('compte l’avantage matériel', () => {
    expect(materialBalance(START_FEN)).toBe(0);
    expect(materialBalance('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1')).toBe(9);
  });
});

describe('suivi des pièces', () => {
  const follow = (moves: string, fen = START_FEN) => {
    const chess = new Chess(fen);
    const before = createBoard(parsePieces(fen));
    for (const move of moves.split(' ')) chess.move(move);
    const after = reconcile(before, parsePieces(chess.fen()));
    const idAt = (board: typeof before, square: string) => board.pieces.find((p) => p.square === square)?.id;
    return { before, after, moved: (from: string, to: string) => idAt(before, from) === idAt(after, to) };
  };

  it('fait glisser une pièce sans la recréer', () => {
    const { after, moved } = follow('e4');
    expect(moved('e2', 'e4')).toBe(true);
    expect(after.leaving).toEqual([]);
  });
  it('déplace le roi et la tour au roque', () => {
    const { moved } = follow('O-O-O', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(moved('e1', 'c1') && moved('a1', 'd1') && moved('h1', 'h1')).toBe(true);
  });
  it('retire le pion pris en passant', () => {
    const { after, moved } = follow('exd6', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    expect(moved('e5', 'd6')).toBe(true);
    expect(after.leaving.map((piece) => piece.square)).toEqual(['d5']);
  });
  it('transforme le pion promu, même en prenant', () => {
    const { after, moved } = follow('bxa8=N', 'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1');
    expect(moved('b7', 'a8')).toBe(true);
    expect(after.pieces.find((piece) => piece.square === 'a8')).toMatchObject({ type: 'n', promotedFrom: 'p' });
    expect(after.leaving).toHaveLength(1);
  });
  it('reste cohérent sur une longue suite de positions', () => {
    const chess = new Chess();
    let board = createBoard(parsePieces(chess.fen()));
    let seed = 7;
    while (!chess.isGameOver() && chess.history().length < 200) {
      const moves = chess.moves();
      seed = (seed * 16807) % 2147483647;
      chess.move(moves[seed % moves.length]!);
      board = reconcile(board, parsePieces(chess.fen()));
      const strip = board.pieces.map(({ square, type, color }) => `${square}${color}${type}`).sort();
      expect(strip).toEqual(parsePieces(chess.fen()).map((p) => `${p.square}${p.color}${p.type}`).sort());
      expect(new Set(board.pieces.map((piece) => piece.id)).size).toBe(board.pieces.length);
    }
  });
});

describe('premoves', () => {
  it('ignore les pièces intermédiaires et autorise le roque', () => {
    expect(premoveTargets(START_FEN, 'a1')).toContain('a8');
    expect(premoveTargets(START_FEN, 'e1')).toEqual(expect.arrayContaining(['g1', 'c1', 'e2']));
    expect(premoveTargets(START_FEN, 'e2').sort()).toEqual(['d3', 'e3', 'e4', 'f3']);
    expect(premoveTargets(START_FEN, 'g8').sort()).toEqual(['e7', 'f6', 'h6']);
    expect(premoveTargets(START_FEN, 'e4')).toEqual([]);
  });
});

describe('notation et ouvertures', () => {
  it('traduit et découpe les coups', () => {
    expect(frenchSan('Nxf7+')).toBe('Cxf7+');
    expect(frenchSan('bxa8=Q#')).toBe('bxa8=D#');
    expect(frenchSan('O-O-O')).toBe('O-O-O');
    expect(splitSan('e8=Q+')).toEqual([{ text: 'e8=' }, { piece: 'q' }, { text: '+' }]);
    expect(speakMove({ san: 'Qxf7#', piece: 'q', to: 'f7', captured: 'p', promotion: null })).toBe(
      'dame prend pion en f7, échec et mat',
    );
  });

  it('nomme l’ouverture, même par un autre ordre de coups', () => {
    const fens = (moves: string) => {
      const chess = new Chess();
      return moves.split(' ').map((move) => (chess.move(move), chess.fen()));
    };
    expect(findOpening(fens('e4 c5'))).toBe('Défense sicilienne');
    expect(findOpening(fens('e4 e5 Nf3 Nc6 Bb5 h5'))).toBe('Partie espagnole');
    expect(findOpening(fens('c4 e6 d4 d5 Nc3 Nf6 Bg5 Be7'))).toBe('Gambit dame refusé');
    expect(findOpening([])).toBeNull();
  });

  it('ne propose que des coups légaux, jamais les lignes douteuses', () => {
    const legal = new Chess().moves({ verbose: true }).map((move) => move.lan);
    const moves = bookMoves(START_FEN);
    expect(moves.length).toBeGreaterThan(10);
    expect(moves.every((move) => legal.includes(move))).toBe(true);
    expect(moves).not.toContain('g2g4');
  });
});
