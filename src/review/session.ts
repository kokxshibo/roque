import { createStockfish } from '../engine/uci';
import { attachReview, findReview } from '../game/history';
import type { FinishedGame } from '../game/store';
import type { GameSnapshot } from '../game/types';
import { analyseGame } from './analyse';
import type { GameReview } from './types';

export type ReviewState =
  | { status: 'idle' }
  | { status: 'running'; gameId: string; progress: number }
  | { status: 'done'; gameId: string; review: GameReview }
  | { status: 'failed'; gameId: string };

/** Moteurs lancés en parallèle : assez pour aller vite, pas au point d'étouffer l'appareil. */
const engineCount = () => Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

/** Partie terminée telle que le bilan la voit. */
const finishedOf = (game: GameSnapshot): FinishedGame => ({
  id: game.id,
  setup: game.setup,
  playerColor: game.playerColor,
  moves: game.moves.map((move) => move.uci),
  result: game.result!,
});

/** Lance le bilan d'une partie et le garde en mémoire ; partagé par toute l'interface. */
export class ReviewSession {
  /** Prévenu à chaque bilan disponible, calculé ou retrouvé dans l'historique. */
  constructor(private readonly onReady: (game: FinishedGame, review: GameReview) => void = () => undefined) {}

  private state: ReviewState = { status: 'idle' };
  private readonly listeners = new Set<() => void>();
  private controller: AbortController | null = null;

  getSnapshot = (): ReviewState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Bilan de la partie, recalculé seulement s'il n'est pas déjà archivé. */
  async start(game: GameSnapshot): Promise<void> {
    const current = this.state;
    if (current.status !== 'idle' && current.gameId === game.id && current.status !== 'failed') return;
    this.cancel();
    const cached = findReview(game.id);
    if (cached) {
      this.onReady(finishedOf(game), cached);
      return this.set({ status: 'done', gameId: game.id, review: cached });
    }

    const controller = new AbortController();
    this.controller = controller;
    const engines = Array.from({ length: engineCount() }, createStockfish);
    this.set({ status: 'running', gameId: game.id, progress: 0 });
    try {
      const review = await analyseGame(game.moves, engines, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (!controller.signal.aborted) this.set({ status: 'running', gameId: game.id, progress });
        },
      });
      if (controller.signal.aborted) return;
      attachReview(game.id, review);
      this.onReady(finishedOf(game), review);
      this.set({ status: 'done', gameId: game.id, review });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      this.set({ status: 'failed', gameId: game.id });
    } finally {
      for (const engine of engines) engine.dispose();
    }
  }

  cancel(): void {
    this.controller?.abort();
    this.controller = null;
    if (this.state.status !== 'idle') this.set({ status: 'idle' });
  }

  private set(state: ReviewState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
