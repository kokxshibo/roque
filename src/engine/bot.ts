import { bookMoves } from '../chess/openings';
import { strengthFor } from './levels';
import { Chess } from 'chess.js';
import { styleBonus, type BotStyle } from './personality';
import type { Score } from './score';
import type { Line, SearchRequest, SearchResult } from './uci';

export interface BotRequest {
  elo: number;
  /** Façon de jouer ; équilibrée par défaut. */
  style?: BotStyle;
  fen: string;
  /** Coups joués depuis le début, au format UCI. */
  moves: readonly string[];
  /** Temps restant du bot, s'il y a une pendule. */
  clock: { remaining: number; increment: number } | null;
}

export interface BotPlayer {
  chooseMove(request: BotRequest, signal: AbortSignal): Promise<string>;
}

interface Searcher {
  search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResult>;
}

const MAX_CP = 1500;
/** Un mat vaut plus que tout, mais pas infiniment : un débutant peut passer à côté. */
const MATE_CP = 2200;
/** Un débutant ne suit pas la théorie : l'usage du répertoire augmente avec le niveau. */
const bookChance = (elo: number) => Math.min(Math.max((elo - 400) / 800, 0), 0.95);

/** Ramène un score à une échelle bornée : au-delà, gagner plus ne change rien à la décision. */
export function toCentipawns(score: Score): number {
  if (score.kind === 'cp') return Math.max(-MAX_CP, Math.min(MAX_CP, score.value));
  const value = Math.max(MATE_CP - 50 * Math.abs(score.value), MAX_CP);
  return score.value > 0 ? value : -value;
}

/** Choisit un coup en ajoutant à chaque évaluation une erreur aléatoire d'échelle `noise`. */
export function pickFallibleMove(
  lines: readonly Line[],
  noise: number,
  random = Math.random,
  /** Préférence de style ajoutée à l'évaluation, en centipions. */
  bias: (move: string) => number = () => 0,
): string | null {
  let best: string | null = null;
  let bestValue = -Infinity;
  for (const { move, score } of lines) {
    // Bruit de Gumbel : revient à tirer un coup avec une probabilité exp(score / noise).
    const gumbel = -Math.log(-Math.log(Math.min(Math.max(random(), 1e-9), 1 - 1e-9)));
    const value = toCentipawns(score) + bias(move) + noise * gumbel;
    if (value > bestValue) [best, bestValue] = [move, value];
  }
  return best;
}

export class StockfishBot implements BotPlayer {
  constructor(
    private readonly engine: Searcher,
    private readonly random: () => number = Math.random,
  ) {}

  async chooseMove({ elo, style = 'balanced', fen, moves, clock }: BotRequest, signal: AbortSignal): Promise<string> {
    const theory = bookMoves(fen, style);
    if (theory.length && this.random() < bookChance(elo)) {
      return theory[Math.floor(this.random() * theory.length)]!;
    }

    const strength = strengthFor(elo);
    const bias = (uci: string) => styleBonus(style, new Chess(fen), uci);
    const move =
      strength.kind === 'fallible'
        ? await this.playFallibly(strength.depth, strength.noise, moves, signal, bias)
        : await this.playWithEngine(strength, moves, clock, signal, style === 'balanced' ? null : bias);
    if (!move) throw new Error('Le moteur n’a proposé aucun coup.');
    return move;
  }

  private async playFallibly(
    depth: number,
    noise: number,
    moves: readonly string[],
    signal: AbortSignal,
    bias: (move: string) => number,
  ) {
    const { lines, bestMove } = await this.engine.search(
      { moves, options: { UCI_LimitStrength: false, MultiPV: 256 }, limit: { depth } },
      signal,
    );
    return pickFallibleMove(lines, noise, this.random, bias) ?? bestMove;
  }

  private async playWithEngine(
    strength: { kind: 'limited'; elo: number; movetime: number } | { kind: 'full'; movetime: number },
    moves: readonly string[],
    clock: BotRequest['clock'],
    signal: AbortSignal,
    bias: ((move: string) => number) | null,
  ) {
    // Le bridage de Stockfish étudie déjà quatre variantes : les demander ne change pas sa force,
    // et permet au style de départager des coups de valeur quasi égale. À pleine force, pas de style.
    const styled = bias !== null && strength.kind === 'limited';
    const options: SearchRequest['options'] =
      strength.kind === 'limited'
        ? { UCI_LimitStrength: true, UCI_Elo: strength.elo, MultiPV: styled ? 4 : 1 }
        : { UCI_LimitStrength: false, MultiPV: 1 };
    const budget = clock ? Math.max(clock.remaining / 30 + clock.increment * 0.5, 30) : Infinity;
    const { bestMove, lines } = await this.engine.search(
      { moves, options, limit: { movetime: Math.min(strength.movetime, budget) } },
      signal,
    );
    return styled && bestMove ? preferStyle(lines, bestMove, bias) : bestMove;
  }
}

/** Écart d'évaluation (centipions) en deçà duquel le style peut remplacer le coup choisi. */
const STYLE_MARGIN = 20;

/** Parmi les coups à peine différents du coup choisi, prend celui que le style préfère. */
export function preferStyle(lines: readonly Line[], chosen: string, bias: (move: string) => number): string {
  const reference = lines.find((line) => line.move === chosen);
  if (!reference) return chosen;
  const value = toCentipawns(reference.score);
  let best = chosen;
  let bestBonus = bias(chosen);
  for (const line of lines) {
    if (Math.abs(toCentipawns(line.score) - value) > STYLE_MARGIN) continue;
    const bonus = bias(line.move);
    if (bonus > bestBonus) [best, bestBonus] = [line.move, bonus];
  }
  return best;
}

/**
 * Temps de réflexion affiché, en ms. Un bot qui répond instantanément est désagréable ;
 * il reste vif quand sa pendule presse.
 */
export function thinkingTime(clock: BotRequest['clock'], ply: number, random = Math.random): number {
  const base = ply < 10 ? 450 + 350 * random() : 550 + 900 * random();
  return clock ? Math.min(base, clock.remaining / 40 + clock.increment * 0.4) : base;
}
