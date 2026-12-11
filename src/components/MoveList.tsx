import { useEffect, useRef } from 'react';
import { frenchSan, splitSan } from '../chess/notation';
import type { PlayedMove } from '../game/types';
import type { Grade } from '../review/types';
import { GradeIcon } from './GradeIcon';
import { Piece } from './Piece';
import './MoveList.css';

/** Notes signalées dans la liste ; les autres alourdiraient la lecture. */
const SHOWN = new Set<Grade>(['brilliant', 'great', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']);

interface MoveListProps {
  moves: readonly PlayedMove[];
  viewPly: number;
  grades?: readonly Grade[];
  onGoTo: (ply: number) => void;
}

export function MoveList({ moves, viewPly, grades, onGoTo }: MoveListProps) {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (listRef.current) revealCurrent(listRef.current);
  }, [viewPly, moves.length]);

  // Une partie reprise s'affiche parfois avant les polices, qui changent la largeur des coups.
  useEffect(() => {
    void document.fonts.ready.then(() => listRef.current && revealCurrent(listRef.current));
  }, []);

  const rounds = Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => i);

  return (
    <ol ref={listRef} className="moves" aria-label="Coups joués">
      {rounds.map((round) => (
        <li key={round} className="moves__round">
          <span className="moves__number">{round + 1}.</span>
          {[2 * round, 2 * round + 1].map((index) => {
            const move = moves[index];
            const grade = grades?.[index];
            return (
              move && (
                <button
                  key={index}
                  type="button"
                  className="moves__move"
                  aria-label={frenchSan(move.san)}
                  aria-current={viewPly === index + 1 ? 'step' : undefined}
                  onClick={() => onGoTo(index + 1)}
                >
                  <San san={move.san} />
                  {grade && SHOWN.has(grade) && (
                    <span className="moves__grade">
                      <GradeIcon grade={grade} size={16} />
                    </span>
                  )}
                </button>
              )
            );
          })}
        </li>
      ))}
    </ol>
  );
}

/** Amène le coup affiché au centre, en ne défilant que la liste et jamais la page. */
function revealCurrent(list: HTMLElement): void {
  const current = list.querySelector('[aria-current]');
  if (!current) {
    list.scrollTo({ top: 0, left: 0 });
    return;
  }
  const box = list.getBoundingClientRect();
  const item = current.getBoundingClientRect();
  list.scrollBy({
    top: item.top - box.top - (box.height - item.height) / 2,
    left: item.left - box.left - (box.width - item.width) / 2,
    behavior: 'smooth',
  });
}

function San({ san }: { san: string }) {
  return splitSan(san).map((part, i) =>
    'piece' in part ? (
      <span key={i} className="moves__piece">
        <Piece type={part.piece} color="mono" />
      </span>
    ) : (
      <span key={i}>{part.text}</span>
    ),
  );
}
