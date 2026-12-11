import type { Color } from 'chess.js';
import { toCoords } from '../chess/board';
import type { SquarePair } from '../game/types';

const WIDTH = 0.17;
const HEAD_LENGTH = 0.42;
const HEAD_WIDTH = 0.46;
/** Retrait au départ, pour laisser la pièce lisible. */
const START_GAP = 0.32;

export type ArrowKind = 'hint' | 'user' | 'best' | 'threat';

/** Flèche entre deux cases, dans un repère où chaque case mesure 1. */
export function Arrow({ from, to, orientation, kind }: SquarePair & { orientation: Color; kind: ArrowKind }) {
  const a = toCoords(from, orientation);
  const b = toCoords(to, orientation);
  const length = Math.hypot(b.col - a.col, b.row - a.row);
  const angle = (Math.atan2(b.row - a.row, b.col - a.col) * 180) / Math.PI;
  const neck = length - HEAD_LENGTH;
  const half = WIDTH / 2;
  const points = [
    [START_GAP, -half],
    [neck, -half],
    [neck, -HEAD_WIDTH / 2],
    [length, 0],
    [neck, HEAD_WIDTH / 2],
    [neck, half],
    [START_GAP, half],
  ];
  return (
    <g transform={`translate(${a.col + 0.5} ${a.row + 0.5}) rotate(${angle})`}>
      <polygon className={`arrow arrow--${kind}`} points={points.map((point) => point.join(',')).join(' ')} />
    </g>
  );
}
