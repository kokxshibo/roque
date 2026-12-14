import type { Color } from 'chess.js';
import { X } from 'lucide-react';
import { describeReason, type GameResult } from '../chess/outcome';
import { opponentFor } from '../engine/levels';
import { Avatar, SideAvatar } from './Avatar';
import './ResultDialog.css';

/** « Victoire » ou « Défaite » pour le joueur ; à deux (`playerColor` nul), le camp gagnant. */
export function outcomeTitle(result: GameResult, playerColor: Color | null): string {
  if (!result.winner) return 'Partie nulle';
  if (!playerColor) return result.winner === 'w' ? 'Les blancs gagnent' : 'Les noirs gagnent';
  return result.winner === playerColor ? 'Victoire' : 'Défaite';
}

interface ResultDialogProps {
  result: GameResult;
  playerColor: Color;
  elo: number;
  /** Partie à deux sur le même écran. */
  local: boolean;
  /** Absent si la partie est trop courte pour un bilan. */
  onReview?: () => void;
  onRematch: () => void;
  onNewGame: () => void;
  onClose: () => void;
}

export function ResultDialog({ result, playerColor, elo, local, onReview, onRematch, onNewGame, onClose }: ResultDialogProps) {
  const opponent = opponentFor(elo);
  const won = !local && result.winner === playerColor;
  const reason = describeReason(result);
  return (
    <div
      className="result"
      role="dialog"
      aria-labelledby="result-title"
      data-won={won ? '' : undefined}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <button type="button" className="icon-button result__close" aria-label="Fermer" onClick={onClose}>
        <X size={20} />
      </button>
      {local ? (
        <span className="result__sides">
          <SideAvatar color="w" size={52} />
          <SideAvatar color="b" size={52} />
        </span>
      ) : (
        <Avatar opponent={opponent} size={64} />
      )}
      <h2 id="result-title">{outcomeTitle(result, local ? null : playerColor)}</h2>
      <p>
        {local ? `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.` : `Contre ${opponent.name} (${elo}), ${reason}.`}
      </p>
      <div className="result__actions">
        {onReview && (
          <button type="button" className="button button--primary" autoFocus onClick={onReview}>
            Bilan de la partie
          </button>
        )}
        <div className="result__secondary">
          <button type="button" className={`button${onReview ? '' : ' button--primary'}`} autoFocus={!onReview} onClick={onRematch}>
            Revanche
          </button>
          <button type="button" className="button" onClick={onNewGame}>
            Nouvelle partie
          </button>
        </div>
      </div>
    </div>
  );
}
