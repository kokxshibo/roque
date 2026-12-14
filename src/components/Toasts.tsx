import { useEffect, useSyncExternalStore } from 'react';
import { profiles } from '../game/services';
import { ACHIEVEMENT_ICONS } from './ProfilePanel';
import './Toasts.css';

const DURATION = 5000;

/** Annonce les succès débloqués, un par un, sans interrompre le jeu. */
export function Toasts() {
  const { toasts } = useSyncExternalStore(profiles.subscribe, profiles.getSnapshot);
  const first = toasts[0];

  useEffect(() => {
    if (!first) return;
    const timer = setTimeout(() => profiles.dismiss(first.key), DURATION);
    return () => clearTimeout(timer);
  }, [first?.key]);

  if (!first) return null;
  const Icon = ACHIEVEMENT_ICONS[first.achievement.icon];
  return (
    <div className="toast" role="status" key={first.key}>
      <span className="toast__icon">
        <Icon size={22} />
      </span>
      <span className="toast__text">
        <small>Succès débloqué{toasts.length > 1 ? ` · encore ${toasts.length - 1}` : ''}</small>
        <strong>{first.achievement.title}</strong>
        <span>{first.achievement.description}</span>
      </span>
      <button type="button" className="icon-button toast__close" aria-label="Fermer l’annonce" onClick={() => profiles.dismiss(first.key)}>
        ×
      </button>
    </div>
  );
}
