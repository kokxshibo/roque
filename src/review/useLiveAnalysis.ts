import { useEffect, useRef, useState } from 'react';
import { isAbort } from '../engine/uci';
import { examinePosition, type Searcher } from './analyse';
import { pathKey } from './explore';
import type { ReviewedPosition } from './types';

/**
 * Analyse au fil de l'eau les positions demandées (chemins de coups UCI) et garde les résultats.
 * Une position qui n'est plus demandée voit son analyse annulée.
 */
export function useLiveAnalysis(engine: Searcher, paths: readonly (readonly string[])[]): ReadonlyMap<string, ReviewedPosition> {
  const [results, setResults] = useState<ReadonlyMap<string, ReviewedPosition>>(() => new Map());
  const resultsRef = useRef(results);
  resultsRef.current = results;
  const running = useRef(new Map<string, AbortController>());
  const wanted = paths.map(pathKey);
  const signature = wanted.join('|');

  useEffect(() => {
    for (const [key, controller] of running.current) {
      if (wanted.includes(key)) continue;
      controller.abort();
      running.current.delete(key);
    }
    paths.forEach((path, i) => {
      const key = wanted[i]!;
      if (resultsRef.current.has(key) || running.current.has(key)) return;
      const controller = new AbortController();
      running.current.set(key, controller);
      examinePosition(engine, path, controller.signal)
        .then((position) => {
          if (controller.signal.aborted) return;
          setResults((current) => new Map(current).set(key, position));
        })
        .catch((error: unknown) => {
          if (!isAbort(error)) console.error(error);
        })
        .finally(() => {
          if (running.current.get(key) === controller) running.current.delete(key);
        });
    });
  }, [signature]);

  // Tout s'arrête quand la relecture se ferme.
  useEffect(
    () => () => {
      for (const controller of running.current.values()) controller.abort();
      running.current.clear();
    },
    [],
  );

  return results;
}
