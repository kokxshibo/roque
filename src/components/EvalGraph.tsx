import { useId, useState, type MouseEvent } from 'react';
import { formatVerdict, winChance } from '../engine/score';
import { frenchSan } from '../chess/notation';
import type { PlayedMove } from '../game/types';
import type { Grade, ReviewedPosition } from '../review/types';
import './EvalGraph.css';

const WIDTH = 340;
/** Notes assez marquantes pour apparaître sur la courbe. */
const NOTABLE = new Set<Grade>(['brilliant', 'great', 'miss', 'mistake', 'blunder']);

interface EvalGraphProps {
  positions: readonly ReviewedPosition[];
  moves: readonly PlayedMove[];
  grades: readonly Grade[];
  current: number;
  height?: number;
  onSelect: (ply: number) => void;
}

/**
 * Avantage au fil de la partie : la zone claire représente les chances des blancs. Elle se
 * lit comme la barre d'évaluation couchée dans le temps.
 */
export function EvalGraph({ positions, moves, grades, current, height = 88, onSelect }: EvalGraphProps) {
  const clip = useId();
  const [hovered, setHovered] = useState<number | null>(null);
  const last = Math.max(positions.length - 1, 1);
  const x = (ply: number) => (ply / last) * WIDTH;
  const y = (ply: number) => (1 - winChance(positions[ply]!.verdict)) * height;
  const line = positions.map((_, ply) => `${ply ? 'L' : 'M'}${x(ply).toFixed(1)},${y(ply).toFixed(1)}`).join('');
  const area = `${line}L${WIDTH},${height}L0,${height}Z`;
  const shown = hovered ?? current;

  const plyAt = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.round(Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1) * last);
  };

  const tip = hovered !== null && hovered > 0 ? moves[hovered - 1] : null;

  return (
    <figure className="graph">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Courbe de l’avantage au fil de la partie"
        onPointerMove={(event) => setHovered(plyAt(event))}
        onPointerLeave={() => setHovered(null)}
        onClick={(event) => onSelect(plyAt(event))}
      >
        <defs>
          <clipPath id={clip}>
            <rect width={WIDTH} height={height} rx="6" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect className="graph__black" width={WIDTH} height={height} />
          <path className="graph__white" d={area} />
          <line className="graph__middle" x1="0" x2={WIDTH} y1={height / 2} y2={height / 2} />
          <line className="graph__cursor" x1={x(shown)} x2={x(shown)} y1="0" y2={height} />
        </g>
      </svg>
      {/* Les repères sont en HTML pour rester ronds malgré l'étirement du graphique. */}
      <div className="graph__marks" aria-hidden="true">
        {grades.map((grade, i) =>
          NOTABLE.has(grade) ? (
            <span
              key={i}
              className="graph__dot"
              data-grade={grade}
              style={{ left: `${(x(i + 1) / WIDTH) * 100}%`, top: `${(y(i + 1) / height) * 100}%` }}
            />
          ) : null,
        )}
        <span
          className="graph__now"
          style={{ left: `${(x(shown) / WIDTH) * 100}%`, top: `${(y(shown) / height) * 100}%` }}
        />
      </div>
      {tip && (
        <figcaption
          className="graph__tip"
          style={{
            left: `${(x(hovered!) / WIDTH) * 100}%`,
            // Près des bords, l'étiquette s'aligne au lieu de déborder du panneau.
            translate: hovered! / last < 0.2 ? '-10% 0' : hovered! / last > 0.8 ? '-90% 0' : '-50% 0',
          }}
        >
          {Math.ceil(hovered! / 2)}
          {tip.color === 'w' ? '.' : '…'} {frenchSan(tip.san)} <b>{formatVerdict(positions[hovered!]!.verdict)}</b>
        </figcaption>
      )}
    </figure>
  );
}
