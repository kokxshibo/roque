import { useEffect, useRef, useState } from 'react';
import type { Analyst } from '../engine/analyst';
import type { Score } from '../engine/score';
import { sounds } from './sounds';
import { loadPreferences, savePreferences, type Preferences } from './storage';
import type { GameSnapshot } from './types';

export function usePreferences() {
  const [preferences, setPreferences] = useState(loadPreferences);

  useEffect(() => {
    savePreferences(preferences);
    const root = document.documentElement;
    root.dataset.board = preferences.boardTheme;
    root.dataset.appearance = preferences.appearance;
  }, [preferences]);

  const update = (changes: Partial<Preferences>) =>
    setPreferences((current) => ({ ...current, ...changes }));
  return [preferences, update] as const;
}

/** Joue le son correspondant à ce qui vient de changer sur l'échiquier. */
export function useGameSounds(game: GameSnapshot, enabled: boolean): void {
  const previous = useRef(game);

  useEffect(() => {
    const unlock = () => sounds.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    const before = previous.current;
    previous.current = game;
    if (!enabled || before === game) return;

    if (game.phase === 'playing' && before.phase !== 'playing') sounds.start();
    else if (game.moves.length > before.moves.length) sounds.move(game.moves.at(-1)!);
    else if (game.viewPly === before.viewPly + 1) sounds.move(game.moves[game.viewPly - 1]!);
    else if (game.viewPly !== before.viewPly && game.phase !== 'setup') sounds.step();

    if (game.result && !before.result) sounds.end(game.result, game.result.winner === game.playerColor);
  }, [game, enabled]);
}

/** Évaluation de la position affichée, du point de vue des blancs. */
export function useEvaluation(analyst: Analyst, fen: string, enabled: boolean): Score | null {
  const [score, setScore] = useState<Score | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    analyst
      .evaluate(fen, (evaluation) => setScore(evaluation.score), controller.signal)
      .catch(() => {
        /* Recherche annulée ou moteur indisponible : on garde la dernière valeur connue. */
      });
    return () => controller.abort();
  }, [analyst, fen, enabled]);

  return enabled ? score : null;
}
