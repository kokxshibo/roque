import { START_FEN } from '../chess/board';
import { bookMoves } from '../chess/openings';
import { StockfishAnalyst } from '../engine/analyst';
import { StockfishBot } from '../engine/bot';
import { MAX_ELO, MIN_ELO } from '../engine/levels';
import { createStockfish } from '../engine/uci';
import { ReviewSession } from '../review/session';
import { archiveGame } from './history';
import { ProfileStore } from './profileStore';
import { loadGame, loadSetup, saveGame, saveSetup } from './storage';
import { DEFAULT_SETUP, GameStore } from './store';
import type { GameSetup } from './types';

const botEngine = createStockfish();
export const profiles = new ProfileStore();
export const reviews = new ReviewSession((game, review) => profiles.recordReview(game, review));
/** Moteur à pleine force : indices et évaluation en partie, coups essayés pendant le bilan. */
export const analysisEngine = createStockfish();
export const analyst = new StockfishAnalyst(analysisEngine);

export const store = new GameStore(
  { bot: new StockfishBot(botEngine), analyst },
  sanitize({ ...DEFAULT_SETUP, ...loadSetup() }),
);

function sanitize(setup: GameSetup): GameSetup {
  const elo = Number.isFinite(setup.elo) ? Math.min(Math.max(setup.elo, MIN_ELO), MAX_ELO) : DEFAULT_SETUP.elo;
  return { ...setup, elo };
}

/** Reprend la partie interrompue, puis garde une copie à jour de la partie en cours. */
export function connectStorage(): void {
  const saved = loadGame();
  if (saved) store.restore(saved);
  const persist = () => saveGame(store.save());
  let archived = '';
  let previous = store.getSnapshot();
  store.subscribe(() => {
    persist();
    const snapshot = store.getSnapshot();
    saveSetup(snapshot.setup);
    // Seule une partie qui se termine sous nos yeux compte pour l'Elo et les succès,
    // pas une partie rouverte depuis l'historique.
    const ended = previous.phase === 'playing' && snapshot.phase === 'over' && previous.id === snapshot.id;
    previous = snapshot;
    if (ended) {
      const finished = store.finished();
      if (finished) profiles.recordGame(finished);
    }
    // Chaque partie terminée rejoint l'historique, une seule fois.
    const finished = store.finished();
    if (finished && finished.id !== archived) {
      archived = finished.id;
      archiveGame(finished);
    }
  });
  // La pendule avance entre deux coups : on fige le temps exact en quittant la page.
  window.addEventListener('pagehide', persist);
}

/** Prépare le moteur du bot et le répertoire d'ouvertures, pour que la partie démarre sans attente. */
export function preload(): void {
  setTimeout(() => bookMoves(START_FEN), 300);
  botEngine.warmUp().catch(() => {
    /* L'échec sera signalé, avec une relance possible, quand le bot devra jouer. */
  });
}
