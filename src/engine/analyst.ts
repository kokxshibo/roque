import { turnOf } from '../chess/board';
import { orient, type Score } from './score';
import type { UciEngine } from './uci';

/** Évaluation du point de vue des blancs. */
export interface Evaluation {
  score: Score;
  depth: number;
}

export interface Analyst {
  /** Analyse une position en continu ; `onUpdate` reçoit des évaluations de plus en plus fiables. */
  evaluate(fen: string, onUpdate: (evaluation: Evaluation) => void, signal: AbortSignal): Promise<void>;
  /** Meilleur coup trouvé, au format UCI. */
  suggest(fen: string, signal: AbortSignal): Promise<string | null>;
  /** Évaluation en centipions pour les blancs. */
  assess(fen: string, signal: AbortSignal): Promise<Score | null>;
}

const toWhite = (score: Score, fen: string): Score => orient(score, turnOf(fen));

/** Moteur à pleine force, séparé de celui du bot pour que les analyses ne le ralentissent pas. */
export class StockfishAnalyst implements Analyst {
  constructor(private readonly engine: UciEngine) {}

  async evaluate(fen: string, onUpdate: (evaluation: Evaluation) => void, signal: AbortSignal): Promise<void> {
    await this.engine.search(
      { fen, options: { MultiPV: 1 }, limit: { depth: 20, movetime: 2500 } },
      signal,
      ({ score, depth, rank }) => {
        // Les toutes premières profondeurs feraient trembler la barre pour rien.
        if (rank === 1 && (depth >= 8 || score.kind === 'mate')) onUpdate({ score: toWhite(score, fen), depth });
      },
    );
  }

  async suggest(fen: string, signal: AbortSignal): Promise<string | null> {
    return (await this.engine.search({ fen, options: { MultiPV: 1 }, limit: { movetime: 700 } }, signal)).bestMove;
  }

  async assess(fen: string, signal: AbortSignal): Promise<Score | null> {
    const { lines } = await this.engine.search({ fen, options: { MultiPV: 1 }, limit: { movetime: 400 } }, signal);
    return lines[0] ? toWhite(lines[0].score, fen) : null;
  }
}
