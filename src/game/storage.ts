import type { SavedGame } from './store';
import type { GameSetup } from './types';

export type BoardTheme = 'petrole' | 'tournoi' | 'noyer' | 'ardoise';
export type Appearance = 'auto' | 'light' | 'dark';

export interface Preferences {
  sound: boolean;
  evalBar: boolean;
  legalMoves: boolean;
  boardTheme: BoardTheme;
  appearance: Appearance;
}

export const DEFAULT_PREFERENCES: Preferences = {
  sound: true,
  evalBar: false,
  legalMoves: true,
  boardTheme: 'petrole',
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

export const loadPreferences = (): Preferences => ({
  ...DEFAULT_PREFERENCES,
  ...read<Partial<Preferences>>(KEYS.preferences),
});
export const savePreferences = (preferences: Preferences): void => write(KEYS.preferences, preferences);

export const loadSetup = (): GameSetup | null => read<GameSetup>(KEYS.setup);
export const saveSetup = (setup: GameSetup): void => write(KEYS.setup, setup);

export const loadGame = (): SavedGame | null => read<SavedGame>(KEYS.game);
export const saveGame = (game: SavedGame | null): void => write(KEYS.game, game);
