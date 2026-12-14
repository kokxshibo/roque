import { useEffect, useState } from 'react';
import { turnOf } from '../chess/board';
import { orient, type Score } from '../engine/score';
import type { UciEngine } from '../engine/uci';

export interface EngineLine {
  moves: string[];
  /** Du point de vue des blancs. */
  score: Score;
}

export interface EngineLines {
  fen: string;
  depth: number;
  lines: EngineLine[];
}

const CHOICES = 3;
/** Une analyse se poursuit longtemps : elle s'arrête d'elle-même à cette profondeur. */
const LIMIT = { depth: 24, movetime: 30_000 };
/** Rafraîchissement de l'affichage, en ms : assez vif sans faire clignoter les lignes. */
const THROTTLE = 250;

/** Les meilleures variantes de la position, mises à jour en continu pendant la recherche. */
export function useEngineLines(engine: UciEngine, fen: string | null): EngineLines | null {
  const [state, setState] = useState<EngineLines | null>(null);

  useEffect(() => {
    if (!fen) return;
    const controller = new AbortController();
    const turn = turnOf(fen);
    const latest = new Map<number, { depth: number; line: EngineLine }>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const ranked = [...latest.entries()].sort(([a], [b]) => a - b).map(([, entry]) => entry);
      setState({ fen, depth: ranked[0]?.depth ?? 0, lines: ranked.map((entry) => entry.line) });
    };
    engine
      .search({ fen, options: { MultiPV: CHOICES }, limit: LIMIT }, controller.signal, ({ rank, depth, pv, score }) => {
        latest.set(rank, { depth, line: { moves: pv, score: orient(score, turn) } });
        timer ??= setTimeout(flush, THROTTLE);
      })
      .then(flush)
      .catch(() => undefined);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [engine, fen]);

  return state && state.fen === fen ? state : null;
}
