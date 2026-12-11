import type { CSSProperties, KeyboardEvent } from 'react';
import { ELO_STEP, MAX_ELO, MIN_ELO, OPPONENTS, opponentFor } from '../engine/levels';
import { Avatar } from './Avatar';
import { Piece } from './Piece';
import './LevelPicker.css';

const RESOLUTION = 1000;
const LAST = OPPONENTS.length - 1;

/** Place un Elo sur la piste : chaque bot tombe pile sous son portrait. */
function toPosition(elo: number): number {
  const index = Math.min(OPPONENTS.indexOf(opponentFor(elo)), LAST - 1);
  const from = OPPONENTS[index]!.elo;
  const to = OPPONENTS[index + 1]!.elo;
  return index + (elo - from) / (to - from);
}

function toElo(position: number): number {
  const index = Math.min(Math.floor(position), LAST - 1);
  const from = OPPONENTS[index]!.elo;
  const to = OPPONENTS[index + 1]!.elo;
  return clampElo(from + (position - index) * (to - from));
}

const clampElo = (elo: number) =>
  Math.min(Math.max(Math.round(elo / ELO_STEP) * ELO_STEP, MIN_ELO), MAX_ELO);

const KEY_STEPS: Record<string, number> = {
  ArrowRight: ELO_STEP,
  ArrowUp: ELO_STEP,
  ArrowLeft: -ELO_STEP,
  ArrowDown: -ELO_STEP,
  PageUp: 5 * ELO_STEP,
  PageDown: -5 * ELO_STEP,
};

export function LevelPicker({ elo, onChange }: { elo: number; onChange: (elo: number) => void }) {
  const opponent = opponentFor(elo);
  const position = toPosition(elo);

  const handleKeyDown = (event: KeyboardEvent) => {
    const step = KEY_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    onChange(clampElo(elo + step));
  };

  return (
    <div className="level" style={{ '--count': OPPONENTS.length } as CSSProperties}>
      <div className="level__card">
        <div key={opponent.name} className="level__portrait">
          <Avatar opponent={opponent} size={84} />
        </div>
        <div className="level__identity">
          <p className="level__name">{opponent.name}</p>
          <p className="level__elo">
            {elo} <span>Elo</span>
          </p>
        </div>
        <p className="level__description">{opponent.description}</p>
      </div>

      <div className="level__ladder">
        {OPPONENTS.map((candidate) => (
          <button
            key={candidate.name}
            type="button"
            tabIndex={-1}
            className="level__step"
            data-active={candidate === opponent ? '' : undefined}
            title={`${candidate.name}, ${candidate.elo} Elo`}
            aria-label={`${candidate.name}, ${candidate.elo} Elo`}
            style={{ '--tint': `oklch(0.74 0.105 ${candidate.hue})` } as CSSProperties}
            onClick={() => onChange(candidate.elo)}
          >
            <Piece type={candidate.piece} color="mono" />
          </button>
        ))}
      </div>

      <input
        type="range"
        className="level__slider"
        min={0}
        max={LAST * RESOLUTION}
        value={Math.round(position * RESOLUTION)}
        style={{ '--fill': position / LAST } as CSSProperties}
        aria-label="Niveau de l’adversaire"
        aria-valuetext={`${opponent.name}, ${elo} Elo`}
        onChange={(event) => onChange(toElo(Number(event.target.value) / RESOLUTION))}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
}
