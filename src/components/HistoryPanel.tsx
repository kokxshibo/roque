import { Undo2 } from 'lucide-react';
import { opponentFor } from '../engine/levels';
import type { ArchivedGame } from '../game/history';
import { Avatar } from './Avatar';
import { outcomeTitle } from './ResultDialog';
import './HistoryPanel.css';

const DAY = 86_400_000;

function when(timestamp: number): string {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const today = new Date().setHours(0, 0, 0, 0);
  if (timestamp >= today) return `Aujourd’hui, ${time}`;
  if (timestamp >= today - DAY) return `Hier, ${time}`;
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
}

interface HistoryPanelProps {
  games: readonly ArchivedGame[];
  onOpen: (game: ArchivedGame) => void;
  onClose: () => void;
}

export function HistoryPanel({ games, onOpen, onClose }: HistoryPanelProps) {
  return (
    <div className="history">
      <header className="review__header">
        <button type="button" className="icon-button" aria-label="Retour" title="Retour" onClick={onClose}>
          <Undo2 size={20} />
        </button>
        <h1>Tes parties</h1>
      </header>
      {games.length ? (
        <ul className="history__list">
          {games.map((game) => {
            const opponent = opponentFor(game.setup.elo);
            const outcome = outcomeTitle(game.result, game.playerColor);
            const accuracy = game.review?.accuracy[game.playerColor];
            return (
              <li key={game.id}>
                <button type="button" onClick={() => onOpen(game)}>
                  <Avatar opponent={opponent} size={38} />
                  <span className="history__main">
                    <span className="history__outcome" data-outcome={!game.result.winner ? 'draw' : game.result.winner === game.playerColor ? 'win' : 'loss'}>
                      {outcome}
                    </span>
                    <span className="history__detail">
                      contre {opponent.name} ({game.setup.elo}) · {Math.ceil(game.moves.length / 2)} coups
                    </span>
                  </span>
                  <span className="history__side">
                    {accuracy != null && <strong>{accuracy.toFixed(1).replace('.', ',')}</strong>}
                    <span>{when(game.playedAt)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="history__empty">Tes parties terminées apparaîtront ici, prêtes à être revues.</p>
      )}
    </div>
  );
}
