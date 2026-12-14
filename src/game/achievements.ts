import { OPPONENTS } from '../engine/levels';
import { winChance } from '../engine/score';
import type { GameReview } from '../review/types';
import type { Profile } from './profile';
import type { FinishedGame } from './store';
import type { PlayedMove } from './types';

/** Ce qui peut débloquer un succès. */
export type AchievementEvent =
  | { kind: 'game'; game: FinishedGame; moves: readonly PlayedMove[]; profile: Profile }
  | { kind: 'review'; game: FinishedGame; review: GameReview; profile: Profile }
  | { kind: 'puzzles'; streak: number; solved: number; completedTiers: readonly string[] }
  | { kind: 'counter'; profile: Profile };

export type AchievementIcon =
  | 'flag'
  | 'trophy'
  | 'crown'
  | 'swords'
  | 'zap'
  | 'footprints'
  | 'castle'
  | 'clock'
  | 'mountain'
  | 'users'
  | 'sparkles'
  | 'shield'
  | 'target'
  | 'rocket'
  | 'search'
  | 'puzzle'
  | 'flame'
  | 'medal'
  | 'trending'
  | 'share';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: AchievementIcon;
  /** Pour les succès à compteur : objectif et avancement. */
  goal?: number;
  progress?: (profile: Profile) => number;
  unlocks: (event: AchievementEvent) => boolean;
}

const local = (game: FinishedGame) => game.setup.opponent === 'human';
const playerWon = (game: FinishedGame) => !local(game) && game.result.winner === game.playerColor;
/** Coups joués par le joueur : les siens contre un bot, tous dans une partie à deux. */
const ownMoves = (game: FinishedGame, moves: readonly PlayedMove[]) =>
  local(game) ? moves : moves.filter((move) => move.color === game.playerColor);

function beat(elo: number, title: string): Achievement {
  return {
    id: `beat-${elo}`,
    title,
    description: `Battre un bot de ${elo} Elo ou plus.`,
    icon: elo >= 2500 ? 'crown' : 'trophy',
    unlocks: (event) => event.kind === 'game' && playerWon(event.game) && event.game.setup.elo >= elo,
  };
}

function rated(rating: number): Achievement {
  return {
    id: `rating-${rating}`,
    title: `${rating} Elo`,
    description: `Atteindre un Elo estimé de ${rating}.`,
    icon: 'trending',
    unlocks: (event) => event.kind === 'game' && event.profile.rating >= rating,
  };
}

function tier(id: string, label: string): Achievement {
  return {
    id: `tier-${id}`,
    title: `Palier ${label} terminé`,
    description: `Faire les 100 problèmes « ${label} » du mat en 1.`,
    icon: id === 'expert' ? 'crown' : 'medal',
    unlocks: (event) => event.kind === 'puzzles' && event.completedTiers.includes(id),
  };
}

const playedGames = (profile: Profile) => profile.games.length;
const name = (elo: number) => OPPONENTS.find((opponent) => opponent.elo === elo)!.name;

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-game',
    title: 'Première partie',
    description: 'Terminer une partie contre l’ordinateur.',
    icon: 'flag',
    unlocks: (event) => event.kind === 'game' && !local(event.game),
  },
  {
    id: 'first-win',
    title: 'Première victoire',
    description: 'Battre un bot, quel que soit son niveau.',
    icon: 'trophy',
    unlocks: (event) => event.kind === 'game' && playerWon(event.game),
  },
  {
    id: 'first-mate',
    title: 'Échec et mat !',
    description: 'Mater un bot.',
    icon: 'swords',
    unlocks: (event) => event.kind === 'game' && playerWon(event.game) && event.game.result.reason === 'checkmate',
  },
  beat(800, `Plus fort que ${name(800)}`),
  beat(1100, `Plus fort que ${name(1100)}`),
  beat(1400, `Plus fort qu’${name(1400)}`),
  beat(1700, `Plus fort que ${name(1700)}`),
  beat(2000, `Plus fort que ${name(2000)}`),
  beat(2500, `Plus fort qu’${name(2500)}`),
  { ...beat(3200, 'L’impossible'), description: 'Battre Stockfish à pleine puissance.' },
  {
    id: 'quick-mate',
    title: 'Le coup du berger',
    description: 'Mater un bot en quatre coups ou moins.',
    icon: 'zap',
    unlocks: (event) =>
      event.kind === 'game' &&
      playerWon(event.game) &&
      event.game.result.reason === 'checkmate' &&
      Math.ceil(event.game.moves.length / 2) <= 4,
  },
  {
    id: 'en-passant',
    title: 'En passant',
    description: 'Prendre un pion en passant.',
    icon: 'footprints',
    unlocks: (event) => event.kind === 'game' && ownMoves(event.game, event.moves).some((move) => move.enPassant),
  },
  {
    id: 'underpromotion',
    title: 'Sous-promotion',
    description: 'Promouvoir un pion en cavalier, en fou ou en tour.',
    icon: 'sparkles',
    unlocks: (event) =>
      event.kind === 'game' && ownMoves(event.game, event.moves).some((move) => move.promotion && move.promotion !== 'q'),
  },
  {
    id: 'queenside',
    title: 'Grand roque',
    description: 'Roquer du côté de la dame.',
    icon: 'castle',
    unlocks: (event) => event.kind === 'game' && ownMoves(event.game, event.moves).some((move) => move.san.startsWith('O-O-O')),
  },
  {
    id: 'time-win',
    title: 'Au temps',
    description: 'Gagner à la pendule.',
    icon: 'clock',
    unlocks: (event) => event.kind === 'game' && playerWon(event.game) && event.game.result.reason === 'timeout',
  },
  {
    id: 'marathon',
    title: 'Marathon',
    description: 'Jouer une partie de plus de 80 coups.',
    icon: 'mountain',
    unlocks: (event) => event.kind === 'game' && event.game.moves.length > 160,
  },
  {
    id: 'games-10',
    title: 'Habitué',
    description: 'Jouer 10 parties contre les bots.',
    icon: 'medal',
    goal: 10,
    progress: playedGames,
    unlocks: (event) => event.kind === 'game' && playedGames(event.profile) >= 10,
  },
  {
    id: 'games-50',
    title: 'Passionné',
    description: 'Jouer 50 parties contre les bots.',
    icon: 'flame',
    goal: 50,
    progress: playedGames,
    unlocks: (event) => event.kind === 'game' && playedGames(event.profile) >= 50,
  },
  {
    id: 'local-game',
    title: 'Entre amis',
    description: 'Terminer une partie à deux sur le même écran.',
    icon: 'users',
    unlocks: (event) => event.kind === 'game' && local(event.game),
  },
  {
    id: 'brilliant',
    title: 'Coup brillant',
    description: 'Jouer un coup brillant, selon le bilan.',
    icon: 'sparkles',
    unlocks: (event) =>
      event.kind === 'review' &&
      !local(event.game) &&
      event.review.grades.some((grade, i) => grade === 'brilliant' && i % 2 === (event.game.playerColor === 'w' ? 0 : 1)),
  },
  {
    id: 'clean',
    title: 'Sans faute',
    description: 'Jouer une partie d’au moins 20 coups sans erreur ni gaffe.',
    icon: 'shield',
    unlocks: (event) =>
      event.kind === 'review' &&
      !local(event.game) &&
      event.game.moves.length >= 40 &&
      playerGrades(event).every((grade) => grade !== 'mistake' && grade !== 'blunder' && grade !== 'miss'),
  },
  {
    id: 'accuracy-90',
    title: 'Chirurgical',
    description: 'Au moins 90 % de précision sur une partie d’au moins 20 coups.',
    icon: 'target',
    unlocks: (event) =>
      event.kind === 'review' &&
      !local(event.game) &&
      event.game.moves.length >= 40 &&
      (event.review.accuracy[event.game.playerColor] ?? 0) >= 90,
  },
  {
    id: 'comeback',
    title: 'Remontada',
    description: 'Gagner une partie où tes chances de gain étaient tombées sous 20 %.',
    icon: 'rocket',
    unlocks: (event) =>
      event.kind === 'review' &&
      playerWon(event.game) &&
      event.review.positions.some(({ verdict }) => {
        const white = winChance(verdict);
        return (event.game.playerColor === 'w' ? white : 1 - white) < 0.2;
      }),
  },
  {
    id: 'reviews-10',
    title: 'Analyste',
    description: 'Ouvrir le bilan de 10 parties.',
    icon: 'search',
    goal: 10,
    progress: (profile) => profile.counters.reviews,
    unlocks: (event) => (event.kind === 'review' || event.kind === 'counter') && event.profile.counters.reviews >= 10,
  },
  {
    id: 'puzzle-1',
    title: 'Premier mat en 1',
    description: 'Résoudre un problème de mat en 1.',
    icon: 'puzzle',
    unlocks: (event) => event.kind === 'puzzles' && event.solved >= 1,
  },
  {
    id: 'streak-10',
    title: 'Série de 10',
    description: 'Trouver 10 mats en 1 d’affilée, du premier coup.',
    icon: 'flame',
    unlocks: (event) => event.kind === 'puzzles' && event.streak >= 10,
  },
  {
    id: 'streak-25',
    title: 'Inarrêtable',
    description: 'Trouver 25 mats en 1 d’affilée, du premier coup.',
    icon: 'zap',
    unlocks: (event) => event.kind === 'puzzles' && event.streak >= 25,
  },
  tier('facile', 'facile'),
  tier('moyen', 'moyen'),
  tier('difficile', 'difficile'),
  tier('expert', 'expert'),
  rated(1000),
  rated(1400),
  rated(1800),
  {
    id: 'analysis',
    title: 'Explorateur',
    description: 'Analyser une position sur l’échiquier libre.',
    icon: 'search',
    unlocks: (event) => event.kind === 'counter' && event.profile.counters.analyses >= 1,
  },
  {
    id: 'share',
    title: 'Partage',
    description: 'Partager un problème ou une position.',
    icon: 'share',
    unlocks: (event) => event.kind === 'counter' && event.profile.counters.shares >= 1,
  },
];

function playerGrades(event: Extract<AchievementEvent, { kind: 'review' }>) {
  const parity = event.game.playerColor === 'w' ? 0 : 1;
  return event.review.grades.filter((_, i) => i % 2 === parity);
}

/** Succès que l'événement débloque et qui ne l'étaient pas encore. */
export function newlyUnlocked(profile: Profile, event: AchievementEvent): Achievement[] {
  return ACHIEVEMENTS.filter((achievement) => !profile.achievements[achievement.id] && achievement.unlocks(event));
}
