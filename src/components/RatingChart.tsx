import { useState, type PointerEvent } from 'react';
import { opponentFor } from '../engine/levels';
import { START_RATING, type RatedGame } from '../game/profile';
import './RatingChart.css';

const WIDTH = 340;
const HEIGHT = 120;
const STEP = 50;

const RESULT_WORDS = { 1: 'victoire', 0.5: 'nulle', 0: 'défaite' } as const;

/** Évolution de l'Elo estimé, partie après partie. Une seule série : pas de légende, le titre suffit. */
export function RatingChart({ games }: { games: readonly RatedGame[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const values = [games[0]?.before ?? START_RATING, ...games.map((game) => game.after)];
  const low = Math.floor((Math.min(...values) - 20) / STEP) * STEP;
  const high = Math.ceil((Math.max(...values) + 20) / STEP) * STEP;
  const last = Math.max(values.length - 1, 1);
  const x = (index: number) => (index / last) * WIDTH;
  const y = (value: number) => HEIGHT - ((value - low) / (high - low)) * HEIGHT;
  const path = values.map((value, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(value).toFixed(1)}`).join('');
  const ticks = [low, Math.round((low + high) / 2 / STEP) * STEP, high].filter((tick, i, all) => all.indexOf(tick) === i);

  const indexAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.round(Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1) * last);
  };
  const shown = hovered ?? values.length - 1;
  const game = shown > 0 ? games[shown - 1] : undefined;

  return (
    <figure className="rating-chart">
      <div
        className="rating-chart__plot"
        role="img"
        aria-label={`Évolution de l’Elo estimé : de ${values[0]} à ${values.at(-1)} en ${games.length} parties`}
        onPointerMove={(event) => setHovered(indexAt(event))}
        onPointerLeave={() => setHovered(null)}
      >
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          {ticks.map((tick) => (
            <line key={tick} className="rating-chart__grid" x1="0" x2={WIDTH} y1={y(tick)} y2={y(tick)} />
          ))}
          <path className="rating-chart__area" d={`${path}L${WIDTH},${HEIGHT}L0,${HEIGHT}Z`} />
          <path className="rating-chart__line" d={path} />
        </svg>
        {ticks.map((tick) => (
          <span key={tick} className="rating-chart__tick" style={{ top: `${(y(tick) / HEIGHT) * 100}%` }}>
            {tick}
          </span>
        ))}
        <span className="rating-chart__dot" style={{ left: `${(x(shown) / WIDTH) * 100}%`, top: `${(y(values[shown]!) / HEIGHT) * 100}%` }} />
      </div>
      <figcaption className="rating-chart__caption">
        {game ? (
          <>
            Partie {shown} : {RESULT_WORDS[game.score]} contre {opponentFor(game.elo).name} ({game.elo}),{' '}
            <strong>
              {game.after} ({game.after >= game.before ? '+' : '−'}
              {Math.abs(game.after - game.before)})
            </strong>
          </>
        ) : (
          <>Départ : {values[0]}</>
        )}
      </figcaption>
    </figure>
  );
}
