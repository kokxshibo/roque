import type { Color } from 'chess.js';
import { X } from 'lucide-react';
import { describeReason, type GameResult } from '../chess/outcome';
import { opponentFor } from '../engine/levels';
import { Avatar } from './Avatar';
import './ResultDialog.css';

export function outcomeTitle(result: GameResult, playerColor: Color): string {
  if (!result.winner) return 'Partie nulle';
  return result.winner === playerColor ? 'Victoire' : 'Défaite';
}

interface ResultDialogProps {
  result: GameResult;
  playerColor: Color;
  elo: number;
  /** Absent si la partie est trop courte pour un bilan. */
  onReview?: () => void;
  onRematch: () => void;
  onNewGame: () => void;
  onClose: () => void;
}

export function ResultDialog({ result, playerColor, elo, onReview, onRematch, onNewGame, onClose }: ResultDialogProps) {
  const opponent = opponentFor(elo);
  const won = result.winner === playerColor;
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
      <Avatar opponent={opponent} size={64} />
      <h2 id="result-title">{outcomeTitle(result, playerColor)}</h2>
      <p>
        Contre {opponent.name} ({elo}), {describeReason(result)}.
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
