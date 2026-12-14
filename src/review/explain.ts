import { Chess, type Color, type PieceSymbol } from 'chess.js';
import { frenchSan } from '../chess/notation';
import type { Verdict } from '../engine/score';
import type { PlayedMove } from '../game/types';
import { allowedMate, chanceFor, mateFor, missedMate } from './grade';
import { findSacrifice, measureExchange, type Exchange } from './material';
import type { GameReview, Grade, Variation } from './types';

/** Comment désigner les deux camps dans les phrases. */
export interface Speakers {
  /** Camp du joueur, tutoyé ; nul pour une partie à deux, où l'on parle des blancs et des noirs. */
  player: Color | null;
  /** Nom du bot. */
  opponent: string;
}

/** Un camp tel qu'il apparaît dans une phrase : « tu », « Nadia » ou « les noirs ». */
interface Party {
  you: boolean;
  plural: boolean;
  /** Sujet en début de phrase : « Nadia », « Les noirs ». */
  subject: string;
  /** « à Nadia », « aux noirs ». */
  dative: string;
  /** « de Nadia », « des noirs ». */
  genitive: string;
  /** Déterminant possessif : « sa », « leur » (ou « ta »). */
  possessive: string;
}

function partyOf(color: Color, { player, opponent }: Speakers): Party {
  if (player === color) return { you: true, plural: false, subject: 'Tu', dative: 'à toi', genitive: 'de toi', possessive: 'ta' };
  if (player === null) {
    const side = color === 'w' ? 'blancs' : 'noirs';
    return { you: false, plural: true, subject: `Les ${side}`, dative: `aux ${side}`, genitive: `des ${side}`, possessive: 'leur' };
  }
  return { you: false, plural: false, subject: opponent, dative: `à ${opponent}`, genitive: `de ${opponent}`, possessive: 'sa' };
}

/** Accorde un verbe avec un camp : « tu pouvais », « Nadia pouvait », « les noirs pouvaient ». */
const conjugate = (party: Party, forms: { you: string; one: string; many: string }) =>
  party.you ? forms.you : party.plural ? forms.many : forms.one;

export interface Explanation {
  grade: Grade;
  /** Fin de phrase après le coup : « est une gaffe ». */
  verdict: string;
  /** Ce qui justifie la note, en une ou deux phrases. */
  reason: string;
  /** Mat que le camp qui vient de jouer avait, et qu'il a laissé passer. */
  missedMate: { moves: number; line: Variation } | null;
  /** Mat que ce coup offre à l'adversaire. */
  allowedMate: { moves: number; line: Variation } | null;
}

export const GRADE_LABELS: Record<Grade, { name: string; plural: string; verdict: string }> = {
  brilliant: { name: 'Brillant', plural: 'Brillants', verdict: 'est un coup brillant' },
  great: { name: 'Super', plural: 'Super coups', verdict: 'est un super coup' },
  best: { name: 'Meilleur', plural: 'Meilleurs', verdict: 'est le meilleur coup' },
  excellent: { name: 'Excellent', plural: 'Excellents', verdict: 'est excellent' },
  good: { name: 'Bon', plural: 'Bons', verdict: 'est un bon coup' },
  book: { name: 'Théorique', plural: 'Théoriques', verdict: 'est un coup théorique' },
  forced: { name: 'Forcé', plural: 'Forcés', verdict: 'est forcé' },
  inaccuracy: { name: 'Imprécision', plural: 'Imprécisions', verdict: 'est une imprécision' },
  mistake: { name: 'Erreur', plural: 'Erreurs', verdict: 'est une erreur' },
  miss: { name: 'Occasion manquée', plural: 'Occasions manquées', verdict: 'est une occasion manquée' },
  blunder: { name: 'Gaffe', plural: 'Gaffes', verdict: 'est une gaffe' },
};

/** Coups d'une variante en notation algébrique, à partir de la position `fen`. */
export function variationSan(fen: string, moves: readonly string[]): string[] {
  const chess = new Chess(fen);
  return moves.map((uci) => chess.move(uci).san);
}

/** Même chose, avec les initiales françaises des pièces. */
export const variationSans = (fen: string, moves: readonly string[]): string[] =>
  variationSan(fen, moves).map(frenchSan);

const PIECE_NAMES: Record<PieceSymbol, [one: string, many: string]> = {
  p: ['un pion', 'pions'],
  n: ['un cavalier', 'cavaliers'],
  b: ['un fou', 'fous'],
  r: ['une tour', 'tours'],
  q: ['la dame', 'dames'],
  k: ['le roi', 'rois'],
};
const NUMBERS = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'];

/** « une tour », « deux pions et un fou ». */
function listPieces(pieces: readonly PieceSymbol[]): string {
  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const parts = order
    .map((type) => [type, pieces.filter((piece) => piece === type).length] as const)
    .filter(([, count]) => count > 0)
    .map(([type, count]) => (count === 1 ? PIECE_NAMES[type][0] : `${NUMBERS[count] ?? count} ${PIECE_NAMES[type][1]}`));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : (parts[0] ?? '');
}

/** Ce qu'un camp récupère dans un échange : « une pièce », « la qualité », « la dame contre une tour ». */
export function describeGain({ won, lost, promoted }: Pick<Exchange, 'won' | 'lost' | 'promoted'>): string {
  const minor = (type: PieceSymbol) => type === 'n' || type === 'b';
  if (promoted && !won.length) return 'une nouvelle dame';
  if (won.length === 1 && lost.length === 1 && won[0] === 'r' && minor(lost[0]!)) return 'la qualité';
  if (!lost.length) return won.length === 1 && minor(won[0]!) ? 'une pièce' : listPieces(won);
  return `${listPieces(won)} contre ${listPieces(lost)}`;
}

/** Comment un camp voit sa position, d'après ses chances de gain. */
function standing(chance: number): string {
  if (chance >= 0.9) return 'gagnante';
  if (chance >= 0.7) return 'nettement meilleure';
  if (chance >= 0.57) return 'un peu meilleure';
  if (chance > 0.43) return 'équilibrée';
  if (chance > 0.3) return 'un peu moins bonne';
  if (chance > 0.1) return 'nettement moins bonne';
  return 'perdante';
}

/** « de équilibrée » devient « d’équilibrée ». */
const elide = (word: string, next: string) => (/^[aeéèiouyh]/i.test(next) ? `${word.slice(0, -1)}’${next}` : `${word} ${next}`);

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

interface MoveContext {
  move: PlayedMove;
  fenBefore: string;
  /** Coup précédent et position qui le précédait. */
  previousMove?: PlayedMove;
  previousFen?: string;
  review: GameReview;
  ply: number;
  opening: string | null;
  speakers: Speakers;
}

/** Explication d'un coup de la partie, à partir de faits vérifiables sur l'échiquier. */
export function explainMove({
  move,
  fenBefore,
  previousMove,
  previousFen,
  review,
  ply,
  opening,
  speakers,
}: MoveContext): Explanation {
  const grade = review.grades[ply]!;
  const before = review.positions[ply]!;
  const after = review.positions[ply + 1]!;
  const mine = move.color === speakers.player;
  const mover = partyOf(move.color, speakers);
  const other = partyOf(move.color === 'w' ? 'b' : 'w', speakers);
  const best = before.choices[0];
  const reply = after.choices[0];
  const bestSan = best ? variationSans(fenBefore, best.moves.slice(0, 1))[0]! : null;

  const missed = missedMate(move, before, after);
  const allowed = allowedMate(move, before, after);
  const result: Explanation = {
    grade,
    verdict: GRADE_LABELS[grade].verdict,
    reason: '',
    missedMate: missed !== null && best ? { moves: missed, line: best } : null,
    allowedMate: allowed !== null && reply ? { moves: allowed, line: reply } : null,
  };

  // Une reprise n'est pas un gain : si l'adversaire vient de prendre, le bilan part d'avant sa prise.
  const previous = ply > 0 && previousMove?.captured ? previousMove : null;
  const measure = (line: readonly string[]) =>
    previous
      ? measureExchange(previousFen!, [previous.uci, ...line], move.color)
      : measureExchange(fenBefore, line, move.color);
  const playedExchange = measure([move.uci, ...(reply?.moves ?? [])]);
  const bestExchange = best ? measure(best.moves) : null;
  const sentences: string[] = [];

  if (after.verdict.kind === 'mated') {
    sentences.push('Échec et mat.');
  } else if (grade === 'forced') {
    sentences.push('C’était le seul coup légal.');
  } else if (grade === 'book') {
    sentences.push(opening ? `Un coup connu de la théorie : ${opening}.` : 'Un coup connu de la théorie des ouvertures.');
  } else if (allowed !== null && reply) {
    const [first] = variationSans(move.fen, reply.moves.slice(0, 1));
    const permits = other.you ? 'te permet' : `permet ${other.dative}`;
    sentences.push(
      allowed === 1
        ? `Ce coup ${permits} de mater immédiatement avec ${first}.`
        : `Ce coup ${permits} de mater en ${allowed} coups, à commencer par ${first}.`,
    );
  } else if (missed !== null && bestSan) {
    const could = conjugate(mover, { you: 'pouvais', one: 'pouvait', many: 'pouvaient' });
    const who = `${mover.subject} ${could}`;
    sentences.push(
      missed === 1
        ? `${who} mater immédiatement avec ${bestSan}.`
        : `${who} mater en ${missed} coups, à commencer par ${bestSan}.`,
    );
  } else if (isNegative(grade)) {
    sentences.push(
      negativeReason({ move, before: before.verdict, after: after.verdict, mover, other, reply, bestSan, playedExchange, bestExchange }),
    );
  } else {
    const sacrifice = grade === 'brilliant' ? findSacrifice(fenBefore, move) : null;
    sentences.push(
      positiveReason({ grade, move, after: after.verdict, mine, mover, sacrifice, bestSan, bestExchange, best }),
    );
  }

  // Un mat plus lointain manqué mérite d'être signalé, même si le coup joué reste bon.
  if (missed !== null && !sentences[0]!.includes('mater')) {
    sentences.push(`Il y avait aussi un mat en ${plural(missed, 'coup')}.`);
  }
  result.reason = sentences.join(' ');
  return result;
}

const isNegative = (grade: Grade) => grade === 'inaccuracy' || grade === 'mistake' || grade === 'blunder' || grade === 'miss';

interface NegativeContext {
  move: PlayedMove;
  before: Verdict;
  after: Verdict;
  mover: Party;
  other: Party;
  reply: Variation | undefined;
  bestSan: string | null;
  playedExchange: Exchange | null;
  bestExchange: Exchange | null;
}

function negativeReason({ move, before, after, mover, other, reply, bestSan, playedExchange, bestExchange }: NegativeContext): string {
  const netPlayed = playedExchange?.net ?? 0;
  const netBest = bestExchange?.net ?? 0;
  // Matériel perdu par rapport au meilleur coup, et confirmé par la suite prévue.
  if (playedExchange && reply && netPlayed <= -1 && netBest - netPlayed >= 1) {
    const [first] = variationSans(move.fen, reply.moves.slice(0, 1));
    const gain = describeGain({ won: playedExchange.lost, lost: playedExchange.won, promoted: playedExchange.conceded });
    return other.you
      ? `Tu pouvais répondre ${first} et gagner ${gain}.`
      : `Avec ${first}, ${other.subject.replace(/^Les /, 'les ')} ${conjugate(other, { you: 'gagnes', one: 'gagne', many: 'gagnent' })} ${gain}.`;
  }
  if (bestExchange && bestSan && netBest >= 1 && netBest - netPlayed >= 1) {
    const gain = describeGain(bestExchange);
    return mover.you ? `${bestSan} te faisait gagner ${gain}.` : `${bestSan} faisait gagner ${gain} ${mover.dative}.`;
  }
  const from = standing(chanceFor(before, move.color));
  const to = standing(chanceFor(after, move.color));
  const whose = mover.you ? 'Ta position' : `La position ${mover.genitive}`;
  const instead = bestSan ? ` ${bestSan} était plus précis.` : '';
  return from === to
    ? `${whose} reste ${to}, mais perd du terrain.${instead}`
    : `${whose} passe ${elide('de', from)} à ${to}.${instead}`;
}

interface PositiveContext {
  grade: Grade;
  move: PlayedMove;
  after: Verdict;
  mine: boolean;
  mover: Party;
  sacrifice: PieceSymbol | null;
  bestSan: string | null;
  bestExchange: Exchange | null;
  best: Variation | undefined;
}

function positiveReason({ grade, move, after, mine, mover, sacrifice, bestSan, bestExchange, best }: PositiveContext): string {
  // Compté depuis la position avant le coup, comme on annonce un mat : ce coup compris.
  const remaining = mateFor(after, move.color);
  const mate = remaining === null ? null : remaining + 1;
  const leadsToMate = mate !== null ? ` Il force le mat en ${plural(mate, 'coup')}.` : '';
  switch (grade) {
    case 'brilliant': {
      // « la qualité », « un cavalier contre un pion », « ta dame ».
      const offered = sacrifice
        ? describeGain({ won: [sacrifice], lost: move.captured ? [move.captured] : [], promoted: 0 })
        : 'une pièce';
      const piece = offered.replace(/^la dame/, `${mover.possessive} dame`);
      const outcome = standing(chanceFor(after, move.color));
      const sacrifices = conjugate(mover, { you: 'sacrifies', one: 'sacrifie', many: 'sacrifient' });
      return `${mover.subject} ${sacrifices} ${piece}, et ${mover.possessive} position reste ${outcome} : le sacrifice est correct.${leadsToMate}`;
    }
    case 'great':
      return `Le seul coup qui ${chanceFor(after, move.color) >= 0.57 ? 'garde l’avantage' : 'tient la position'} : les autres choix étaient nettement moins bons.${leadsToMate}`;
    case 'best': {
      if (mate !== null) return `Le chemin le plus court : il force le mat en ${plural(mate, 'coup')}.`;
      const wins = best?.moves[0] === move.uci && bestExchange && bestExchange.net >= 1;
      return wins
        ? `Le premier choix du moteur : la suite prévue gagne ${describeGain(bestExchange)}.`
        : 'Le premier choix du moteur.';
    }
    case 'excellent':
      if (mate !== null) return `Le mat reste assuré, en ${plural(mate, 'coup')}${bestSan ? `, mais ${bestSan} y menait plus vite` : ''}.`;
      return bestSan ? `Presque aussi fort que ${bestSan}, le choix du moteur.` : 'Presque aussi fort que le choix du moteur.';
    default:
      return bestSan
        ? `Un coup ${mine ? 'correct' : 'solide'}, même si ${bestSan} était plus précis.`
        : 'Un coup solide.';
  }
}
