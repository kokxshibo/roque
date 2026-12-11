import type { Color, PieceSymbol } from 'chess.js';
import type { Coords } from '../chess/board';
import { pieceName } from '../chess/notation';
import { Piece } from './Piece';

const CHOICES: PieceSymbol[] = ['q', 'n', 'r', 'b'];

interface PromotionPickerProps {
  color: Color;
  coords: Coords;
  onPick: (type: PieceSymbol) => void;
  onCancel: () => void;
}

export function PromotionPicker({ color, coords, onPick, onCancel }: PromotionPickerProps) {
  const fromTop = coords.row === 0;
  // La dame reste toujours sur la case de promotion, là où se trouve déjà le pointeur.
  const choices = fromTop ? CHOICES : [...CHOICES].reverse();
  return (
    <div
      className="promotion"
      role="dialog"
      aria-label="Choisis la pièce de promotion"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onCancel();
      }}
      onPointerUp={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
    >
      <div
        className="promotion__choices"
        data-from={fromTop ? 'top' : 'bottom'}
        style={{ left: `${coords.col * 12.5}%` }}
      >
        {choices.map((type) => (
          <button
            key={type}
            type="button"
            autoFocus={type === 'q'}
            aria-label={`Promouvoir en ${pieceName(type)}`}
            onClick={() => onPick(type)}
          >
            <Piece type={type} color={color} />
          </button>
        ))}
      </div>
    </div>
  );
}
