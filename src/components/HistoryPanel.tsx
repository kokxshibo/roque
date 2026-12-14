import { opponentFor } from '../engine/levels';
import type { ArchivedGame } from '../game/history';
import { Avatar, SideAvatar } from './Avatar';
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

interface GameListProps {
  games: readonly ArchivedGame[];
  onOpen: (game: ArchivedGame) => void;
}

/** Dernières parties terminées, à rouvrir pour leur bilan. */
export function GameList({ games, onOpen }: GameListProps) {
  return (
    <>
      {games.length ? (
        <ul className="history__list">
          {games.map((game) => {
            const opponent = opponentFor(game.setup.elo);
            const local = game.setup.opponent === 'human';
            const outcome = outcomeTitle(game.result, local ? null : game.playerColor);
            const accuracy = local ? null : game.review?.accuracy[game.playerColor];
            return (
              <li key={game.id}>
                <button type="button" onClick={() => onOpen(game)}>
                  {local ? <SideAvatar color={game.result.winner ?? 'w'} size={38} /> : <Avatar opponent={opponent} size={38} />}
                  <span className="history__main">
                    <span
                      className="history__outcome"
                      data-outcome={!game.result.winner || local ? 'draw' : game.result.winner === game.playerColor ? 'win' : 'loss'}
                    >
                      {outcome}
                    </span>
                    <span className="history__detail">
                      {local ? 'Partie à deux' : `contre ${opponent.name} (${game.setup.elo})`} ·{' '}
                      {Math.ceil(game.moves.length / 2)} coups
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
    </>
  );
}
