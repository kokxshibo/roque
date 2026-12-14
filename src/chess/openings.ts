import { Chess } from 'chess.js';
import type { BotStyle } from '../engine/personality';

/**
 * Ouvertures nommées. Un `!` final exclut la ligne du répertoire des bots : elle est
 * reconnue si elle apparaît, mais trop douteuse pour être jouée volontairement.
 */
const LINES: readonly (readonly [name: string, moves: string])[] = [
  ['Partie du pion roi', 'e4'],
  ['Partie ouverte', 'e4 e5'],
  ['Partie du cavalier roi', 'e4 e5 Nf3'],
  ['Partie espagnole', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Espagnole, défense Morphy', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
  ['Espagnole, défense berlinoise', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4'],
  ["Espagnole, variante d'échange", 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6'],
  ['Espagnole fermée', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Partie italienne', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6'],
  ['Gambit Evans', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
  ['Défense des deux cavaliers', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O'],
  ['Attaque du Fegatello', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7!'],
  ['Partie écossaise', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6'],
  ['Gambit écossais', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6'],
  ['Partie des quatre cavaliers', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4'],
  ['Partie des trois cavaliers', 'e4 e5 Nf3 Nc6 Nc3'],
  ['Défense russe (Petroff)', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5'],
  ['Défense Philidor', 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7'],
  ['Partie viennoise', 'e4 e5 Nc3 Nf6 f4 d5'],
  ['Partie du fou', 'e4 e5 Bc4 Nf6 d3 c6'],
  ['Gambit du roi', 'e4 e5 f4'],
  ['Gambit du roi accepté', 'e4 e5 f4 exf4 Nf3 g5'],
  ['Gambit du roi refusé', 'e4 e5 f4 Bc5 Nf3 d6'],
  ['Partie du centre', 'e4 e5 d4 exd4!'],
  ['Gambit danois', 'e4 e5 d4 exd4 c3!'],
  ['Attaque Parham', 'e4 e5 Qh5!'],
  ['Gambit Göring', 'e4 e5 Nf3 Nc6 d4 exd4 c3'],
  ['Gambit Schliemann', 'e4 e5 Nf3 Nc6 Bb5 f5!'],
  ['Contre-gambit Falkbeer', 'e4 e5 f4 d5 exd5 e4'],
  ['Gambit letton', 'e4 e5 Nf3 f5!'],
  ['Gambit Blackmar-Diemer', 'd4 d5 e4 dxe4 Nc3 Nf6 f3!'],
  ['Gambit From', 'f4 e5!'],
  ['Défense Damiano', 'e4 e5 Nf3 f6!'],
  ['Défense sicilienne', 'e4 c5'],
  ['Sicilienne ouverte', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  ['Sicilienne Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5'],
  ['Sicilienne Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O'],
  ['Sicilienne Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6'],
  ['Sicilienne Taïmanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7'],
  ['Sicilienne Kan', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
  ['Sicilienne, variante Alapine', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4'],
  ['Sicilienne fermée', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6'],
  ['Sicilienne Rossolimo', 'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7'],
  ['Gambit Smith-Morra', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3'],
  ['Défense française', 'e4 e6'],
  ['Française, variante Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5'],
  ['Française classique', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7'],
  ['Française Tarrasch', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7'],
  ["Française, variante d'avance", 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3'],
  ["Française, variante d'échange", 'e4 e6 d4 d5 exd5 exd5'],
  ['Défense Caro-Kann', 'e4 c6'],
  ['Caro-Kann classique', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6'],
  ["Caro-Kann, variante d'avance", 'e4 c6 d4 d5 e5 Bf5 Nf3 e6'],
  ["Caro-Kann, variante d'échange", 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6'],
  ['Défense scandinave', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6'],
  ['Défense Pirc', 'e4 d6 d4 Nf6 Nc3 g6'],
  ['Défense moderne', 'e4 g6 d4 Bg7'],
  ['Défense Alekhine', 'e4 Nf6 e5 Nd5 d4 d6'],
  ['Défense Nimzowitsch', 'e4 Nc6!'],
  ['Défense Owen', 'e4 b6!'],
  ['Partie du pion dame', 'd4'],
  ['Partie du pion dame, symétrique', 'd4 d5'],
  ['Gambit dame', 'd4 d5 c4'],
  ['Gambit dame refusé', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7'],
  ["Gambit dame, variante d'échange", 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5'],
  ['Gambit dame accepté', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6'],
  ['Défense slave', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4'],
  ['Défense semi-slave', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6'],
  ['Défense Tarrasch', 'd4 d5 c4 e6 Nc3 c5'],
  ['Contre-gambit Albin', 'd4 d5 c4 e5!'],
  ['Système de Londres', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6'],
  ['Système de Londres', 'd4 Nf6 Bf4 e6 e3'],
  ['Système Colle', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3'],
  ['Partie Catalane', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7'],
  ['Attaque Trompowsky', 'd4 Nf6 Bg5'],
  ['Défense indienne', 'd4 Nf6'],
  ['Défense nimzo-indienne', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O'],
  ['Défense ouest-indienne', 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7'],
  ['Défense est-indienne', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O'],
  ['Défense Grünfeld', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['Défense Benoni', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6'],
  ['Gambit Benko', 'd4 Nf6 c4 c5 d5 b5!'],
  ['Gambit de Budapest', 'd4 Nf6 c4 e5!'],
  ['Défense hollandaise', 'd4 f5 g3 Nf6 Bg2 e6'],
  ['Gambit Englund', 'd4 e5!'],
  ['Partie anglaise', 'c4'],
  ['Anglaise, sicilienne inversée', 'c4 e5 Nc3 Nf6 Nf3 Nc6'],
  ['Anglaise symétrique', 'c4 c5 Nf3 Nf6 Nc3 Nc6'],
  ['Ouverture Réti', 'Nf3 d5 c4 e6'],
  ['Attaque est-indienne', 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3'],
  ['Ouverture Zukertort', 'Nf3'],
  ['Ouverture Larsen', 'b3!'],
  ['Ouverture Bird', 'f4!'],
  ['Ouverture hongroise', 'g3!'],
  ['Ouverture polonaise', 'b4!'],
  ['Attaque Grob', 'g4!'],
  ['Ouverture Van Geet', 'Nc3!'],
];

/** Gambits : le répertoire de l'attaquant, même ceux trop risqués pour les autres bots. */
const GAMBITS = new Set([
  'Gambit Evans',
  'Gambit écossais',
  'Gambit du roi',
  'Gambit du roi accepté',
  'Gambit du roi refusé',
  'Gambit danois',
  'Gambit Smith-Morra',
  'Gambit Benko',
  'Gambit de Budapest',
  'Contre-gambit Albin',
  'Partie viennoise',
  'Gambit Göring',
  'Gambit Schliemann',
  'Contre-gambit Falkbeer',
  'Gambit letton',
  'Gambit Blackmar-Diemer',
  'Gambit From',
  'Attaque du Fegatello',
]);

/** Lignes calmes et solides : le répertoire du défenseur. */
const SOLID = new Set([
  'Espagnole, défense berlinoise',
  "Espagnole, variante d'échange",
  'Défense russe (Petroff)',
  'Défense Philidor',
  'Caro-Kann classique',
  "Caro-Kann, variante d'avance",
  "Caro-Kann, variante d'échange",
  "Française, variante d'échange",
  'Française classique',
  'Gambit dame refusé',
  "Gambit dame, variante d'échange",
  'Défense slave',
  'Défense semi-slave',
  'Système de Londres',
  'Système Colle',
  'Partie Catalane',
  'Défense nimzo-indienne',
  'Défense ouest-indienne',
  'Ouverture Réti',
  'Attaque est-indienne',
  'Anglaise symétrique',
]);

type LineKind = 'gambit' | 'solid' | 'neutral';

/** Poids d'une ligne selon le style du bot ; 0 l'exclut du répertoire. */
const WEIGHTS: Record<BotStyle, Record<LineKind, number>> = {
  balanced: { gambit: 1, solid: 1, neutral: 1 },
  attacking: { gambit: 8, solid: 0, neutral: 1 },
  solid: { gambit: 0, solid: 8, neutral: 1 },
};

interface Reply {
  move: string;
  kind: LineKind;
  /** Ligne douteuse : seul l'attaquant la joue, et seulement si c'est un gambit. */
  dubious: boolean;
}

interface OpeningBook {
  names: Map<string, string>;
  replies: Map<string, Reply[]>;
}

let cached: OpeningBook | undefined;

/** Position sans les compteurs : deux ordres de coups différents se rejoignent. */
const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

function book(): OpeningBook {
  if (cached) return cached;
  const names = new Map<string, string>();
  const replies = new Map<string, Reply[]>();
  // Les lignes courtes passent en premier : une variante ne renomme pas sa ligne mère.
  for (const [name, line] of [...LINES].sort((a, b) => a[1].length - b[1].length)) {
    const dubious = line.endsWith('!');
    const kind: LineKind = GAMBITS.has(name) ? 'gambit' : SOLID.has(name) ? 'solid' : 'neutral';
    const chess = new Chess();
    for (const san of line.replace('!', '').split(' ')) {
      const key = positionKey(chess.fen());
      const move = chess.move(san);
      replies.set(key, [...(replies.get(key) ?? []), { move: move.lan, kind, dubious }]);
    }
    const key = positionKey(chess.fen());
    if (!names.has(key)) names.set(key, name);
  }
  cached = { names, replies };
  return cached;
}

/** Nom de la dernière position reconnue parmi celles traversées. */
export function findOpening(fens: readonly string[]): string | null {
  const { names } = book();
  for (let i = Math.min(fens.length, 20) - 1; i >= 0; i--) {
    const name = names.get(positionKey(fens[i]!));
    if (name) return name;
  }
  return null;
}

/**
 * Coups de théorie (UCI) depuis une position, selon le style du bot : un coup y figure autant de
 * fois que son poids, pour qu'un tirage au hasard respecte le répertoire.
 */
export function bookMoves(fen: string, style: BotStyle = 'balanced'): readonly string[] {
  const moves: string[] = [];
  for (const { move, kind, dubious } of book().replies.get(positionKey(fen)) ?? []) {
    if (dubious && !(style === 'attacking' && kind === 'gambit')) continue;
    for (let i = 0; i < WEIGHTS[style][kind]; i++) moves.push(move);
  }
  return moves;
}
