import type { Color, PieceSymbol } from 'chess.js';
import { useEffect, useState, type ReactNode } from 'react';
import { byValue, materialBalance, opposite } from '../chess/board';
import { formatClock, remaining } from '../game/clock';
import type { ClockState, PlayedMove } from '../game/types';
import { Piece } from './Piece';
import './PlayerBar.css';

interface PlayerBarProps {
  name: string;
  detail?: string;
  avatar: ReactNode;
  color: Color;
  /** Coups visibles sur l'échiquier : les prises suivent la relecture. */
  moves: readonly PlayedMove[];
  fen: string;
  clock: ClockState | null;
  thinking?: boolean;
  /** Réplique du bot, affichée dans une bulle. */
  speech?: { text: string; key: number } | null;
}

export function PlayerBar({ name, detail, avatar, color, moves, fen, clock, thinking, speech }: PlayerBarProps) {
  const captured = moves
    .filter((move) => move.color === color && move.captured)
    .map((move) => move.captured!)
    .sort(byValue);
  const balance = materialBalance(fen) * (color === 'w' ? 1 : -1);

  return (
    <div className="player">
      {avatar}
      {speech && (
        <p key={speech.key} className="player__speech" role="status">
          {speech.text}
        </p>
      )}
      <div className="player__info">
        <p className="player__name">
          {name} {detail && <span className="player__detail">{detail}</span>}
          {thinking && (
            <span className="player__thinking" role="status" aria-label="réfléchit">
              <i />
              <i />
              <i />
            </span>
          )}
        </p>
        <Captures pieces={captured} color={opposite(color)} lead={balance} />
      </div>
      {clock && <ClockFace clock={clock} color={color} />}
    </div>
  );
}

function Captures({ pieces, color, lead }: { pieces: PieceSymbol[]; color: Color; lead: number }) {
  return (
    <div className="captures">
      {pieces.map((type, i) => (
        <span key={i} className="captures__piece" data-first={type !== pieces[i - 1] ? '' : undefined}>
          <Piece type={type} color={color} />
        </span>
      ))}
      {lead > 0 && <span className="captures__lead">+{lead}</span>}
    </div>
  );
}

const LOW_TIME = 20_000;

function ClockFace({ clock, color }: { clock: ClockState; color: Color }) {
  const [now, setNow] = useState(() => Date.now());
  const running = clock.running === color;

  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running, clock]);

  const left = remaining(clock, color, now);
  return (
    <div
      className="clock"
      role="timer"
      data-running={running ? '' : undefined}
      data-low={left < LOW_TIME ? '' : undefined}
    >
      {/* Un chiffre par colonne : la pendule ne tressaute pas quand les chiffres changent de largeur. */}
      {[...formatClock(left)].map((char, i) => (
        <span key={i} data-digit={/\d/.test(char) ? '' : undefined}>
          {char}
        </span>
      ))}
    </div>
  );
}
