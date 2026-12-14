import type { SavedGame } from './store';
import type { GameSetup } from './types';

export const BOARD_THEMES = [
  { value: 'petrole', name: 'Pétrole' },
  { value: 'tournoi', name: 'Tournoi' },
  { value: 'noyer', name: 'Noyer' },
  { value: 'ardoise', name: 'Ardoise' },
  { value: 'bois', name: 'Bois' },
  { value: 'marbre', name: 'Marbre' },
  { value: 'corail', name: 'Corail' },
  { value: 'menthe', name: 'Menthe' },
  { value: 'nuit', name: 'Nuit' },
] as const;
export type BoardTheme = (typeof BOARD_THEMES)[number]['value'];

/** Jeux de pièces : celui de Roque, puis ceux repris de Lichess (voir public/pieces/CREDITS.md). */
export const PIECE_SETS = [
  { value: 'roque', name: 'Roque' },
  { value: 'merida', name: 'Merida' },
  { value: 'fantasy', name: 'Fantasy' },
  { value: 'spatial', name: 'Spatial' },
  { value: 'papercut', name: 'Papier' },
  { value: 'shapes', name: 'Formes' },
] as const;
export type PieceSet = (typeof PIECE_SETS)[number]['value'];
export type Appearance = 'auto' | 'light' | 'dark';

export interface Preferences {
  sound: boolean;
  /** Répliques des bots pendant la partie. */
  reactions: boolean;
  evalBar: boolean;
  legalMoves: boolean;
  boardTheme: BoardTheme;
  pieceSet: PieceSet;
  appearance: Appearance;
}

export const DEFAULT_PREFERENCES: Preferences = {
  sound: true,
  reactions: true,
  evalBar: false,
  legalMoves: true,
  boardTheme: 'petrole',
  pieceSet: 'roque',
  appearance: 'auto',
};

const KEYS = { preferences: 'roque:preferences', setup: 'roque:setup', game: 'roque:game' } as const;

// Le stockage peut être indisponible (navigation privée) ou corrompu : l'app s'en passe alors.
function read<T>(key: string): T | null {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Rien à faire : la partie continue sans sauvegarde. */
  }
}

export function loadPreferences(): Preferences {
  const saved = { ...DEFAULT_PREFERENCES, ...read<Partial<Preferences>>(KEYS.preferences) };
  // Une valeur inconnue (ancienne version, stockage modifié) retombe sur le réglage par défaut.
  if (!BOARD_THEMES.some(({ value }) => value === saved.boardTheme)) saved.boardTheme = DEFAULT_PREFERENCES.boardTheme;
  if (!PIECE_SETS.some(({ value }) => value === saved.pieceSet)) saved.pieceSet = DEFAULT_PREFERENCES.pieceSet;
  return saved;
}
export const savePreferences = (preferences: Preferences): void => write(KEYS.preferences, preferences);

export const loadSetup = (): GameSetup | null => read<GameSetup>(KEYS.setup);
export const saveSetup = (setup: GameSetup): void => write(KEYS.setup, setup);

export const loadGame = (): SavedGame | null => read<SavedGame>(KEYS.game);
export const saveGame = (game: SavedGame | null): void => write(KEYS.game, game);
