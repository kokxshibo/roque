import {
  Castle,
  Clock,
  Crown,
  Flag,
  Flame,
  Footprints,
  Medal,
  Mountain,
  Puzzle,
  Rocket,
  Search,
  Share2,
  Shield,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Undo2,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { opponentFor } from '../engine/levels';
import { ACHIEVEMENTS, type AchievementIcon } from '../game/achievements';
import type { ArchivedGame } from '../game/history';
import { PROVISIONAL_GAMES, profileStats } from '../game/profile';
import { profiles } from '../game/services';
import { GameList } from './HistoryPanel';
import { RatingChart } from './RatingChart';
import { Segmented } from './Segmented';
import './ProfilePanel.css';

export const ACHIEVEMENT_ICONS: Record<AchievementIcon, LucideIcon> = {
  flag: Flag,
  trophy: Trophy,
  crown: Crown,
  swords: Swords,
  zap: Zap,
  footprints: Footprints,
  castle: Castle,
  clock: Clock,
  mountain: Mountain,
  users: Users,
  sparkles: Sparkles,
  shield: Shield,
  target: Target,
  rocket: Rocket,
  search: Search,
  puzzle: Puzzle,
  flame: Flame,
  medal: Medal,
  trending: TrendingUp,
  share: Share2,
};

type Tab = 'progress' | 'achievements' | 'games';

const TABS: { value: Tab; label: string }[] = [
  { value: 'progress', label: 'Progression' },
  { value: 'achievements', label: 'Succès' },
  { value: 'games', label: 'Parties' },
];

const percent = (value: number) => `${Math.round(value * 100)} %`;
const decimal = (value: number) => value.toFixed(1).replace('.', ',');

interface ProfilePanelProps {
  games: readonly ArchivedGame[];
  onOpen: (game: ArchivedGame) => void;
  onClose: () => void;
}

export function ProfilePanel({ games, onOpen, onClose }: ProfilePanelProps) {
  const [tab, setTab] = useState<Tab>('progress');
  const { profile } = useSyncExternalStore(profiles.subscribe, profiles.getSnapshot);
  const stats = profileStats(profile);
  const unlocked = ACHIEVEMENTS.filter((achievement) => profile.achievements[achievement.id]).length;
  const last = profile.games.at(-1);

  return (
    <div className="profile">
      <header className="review__header">
        <button type="button" className="icon-button" aria-label="Retour" title="Retour" onClick={onClose}>
          <Undo2 size={20} />
        </button>
        <h1>Ton profil</h1>
      </header>
      <Segmented legend="Rubrique" hideLegend options={TABS} value={tab} onChange={setTab} />

      {tab === 'progress' && (
        <div className="profile__body">
          <div className="profile__rating">
            <p className="profile__elo">
              {profile.rating} <span>Elo estimé</span>
            </p>
            {last && (
              <p className="profile__delta" data-up={last.after >= last.before ? '' : undefined}>
                {last.after >= last.before ? '+' : '−'}
                {Math.abs(last.after - last.before)} à la dernière partie
              </p>
            )}
            <p className="profile__note">
              {stats.played < PROVISIONAL_GAMES
                ? `Estimation provisoire : encore ${PROVISIONAL_GAMES - stats.played} partie${PROVISIONAL_GAMES - stats.played > 1 ? 's' : ''} contre les bots pour l’affiner.`
                : 'Calculé comme un Elo de club, à partir de tes résultats contre les bots, dont le niveau est mesuré.'}
            </p>
          </div>
          {stats.played > 0 && <RatingChart games={profile.games} />}
          <dl className="profile__stats">
            <div>
              <dt>Parties</dt>
              <dd>{stats.played}</dd>
            </div>
            <div>
              <dt>Victoires</dt>
              <dd>{stats.wins}</dd>
            </div>
            <div>
              <dt>Nulles</dt>
              <dd>{stats.draws}</dd>
            </div>
            <div>
              <dt>Défaites</dt>
              <dd>{stats.losses}</dd>
            </div>
            <div className="profile__wide">
              <dt>Meilleure victoire</dt>
              <dd>{stats.bestWin ? `${opponentFor(stats.bestWin).name} (${stats.bestWin})` : '–'}</dd>
            </div>
            <div className="profile__wide">
              <dt>Précision moyenne</dt>
              <dd>
                {stats.averageAccuracy === null
                  ? '–'
                  : `${decimal(stats.averageAccuracy)} % sur ${stats.reviewedGames} bilan${stats.reviewedGames > 1 ? 's' : ''}`}
              </dd>
            </div>
          </dl>
          <section>
            <h2 className="profile__title">Ouvertures favorites</h2>
            {stats.openings.length ? (
              <ol className="profile__openings">
                {stats.openings.map((opening) => (
                  <li key={opening.name}>
                    <span>{opening.name}</span>
                    <small>
                      {opening.played} partie{opening.played > 1 ? 's' : ''} · {percent(opening.score)} des points
                    </small>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="profile__note">Joue quelques parties pour voir apparaître tes ouvertures.</p>
            )}
          </section>
        </div>
      )}

      {tab === 'achievements' && (
        <div className="profile__body">
          <p className="profile__note">
            {unlocked} succès débloqués sur {ACHIEVEMENTS.length}.
          </p>
          <ul className="achievements">
            {ACHIEVEMENTS.map((achievement) => {
              const Icon = ACHIEVEMENT_ICONS[achievement.icon];
              const date = profile.achievements[achievement.id];
              const progress = achievement.progress && achievement.goal ? Math.min(achievement.progress(profile), achievement.goal) : null;
              return (
                <li key={achievement.id} className="achievement" data-unlocked={date ? '' : undefined}>
                  <span className="achievement__icon">
                    <Icon size={20} />
                  </span>
                  <span className="achievement__text">
                    <strong>{achievement.title}</strong>
                    <small>{achievement.description}</small>
                    {date ? (
                      <small className="achievement__date">Débloqué le {new Date(date).toLocaleDateString('fr-FR')}</small>
                    ) : (
                      progress !== null && (
                        <span className="achievement__bar" aria-label={`${progress} sur ${achievement.goal}`}>
                          <span style={{ width: `${(100 * progress) / achievement.goal!}%` }} />
                        </span>
                      )
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {tab === 'games' && (
        <div className="profile__body profile__body--list">
          <GameList games={games} onOpen={onOpen} />
        </div>
      )}
    </div>
  );
}
