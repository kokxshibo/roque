import type { Opponent } from '../engine/levels';
import { Piece } from './Piece';

/** Portrait d'un bot : sa pièce sur un fond à sa couleur. */
export function Avatar({ opponent, size }: { opponent: Opponent; size: number }) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: `oklch(0.74 0.105 ${opponent.hue})` }}
    >
      <Piece type={opponent.piece} color="w" />
    </span>
  );
}

/** Pion d'un camp, pour les parties à deux. */
export function SideAvatar({ color, size }: { color: 'w' | 'b'; size: number }) {
  return (
    <span className="avatar avatar--side" data-side={color} style={{ width: size, height: size }}>
      <Piece type="p" color={color} />
    </span>
  );
}

export function PlayerAvatar({ size }: { size: number }) {
  return (
    <span className="avatar avatar--player" style={{ width: size, height: size }}>
      <Piece type="p" color="mono" />
    </span>
  );
}
