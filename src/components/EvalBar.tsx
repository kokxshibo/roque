import type { Color } from 'chess.js';
import type { CSSProperties } from 'react';
import { formatVerdict, winChance, type Verdict } from '../engine/score';
import './EvalBar.css';

/** Part de la barre revenant aux blancs. Elle n'est pleine que si un mat est annoncé ou joué. */
function whiteShare(verdict: Verdict): number {
  const decided = verdict.kind === 'mate' || verdict.kind === 'mated';
  const chance = winChance(verdict);
  return decided ? Math.round(chance) : Math.min(Math.max(chance, 0.04), 0.96);
}

export function EvalBar({ verdict, orientation }: { verdict: Verdict | null; orientation: Color }) {
  const share = verdict ? whiteShare(verdict) : 0.5;
  const whiteAhead = share >= 0.5;
  const label = verdict && formatVerdict(verdict).replace(/^[+−]/, '');
  return (
    <div
      className="eval"
      role="img"
      aria-label={label ? `Évaluation : ${label} pour les ${whiteAhead ? 'blancs' : 'noirs'}` : 'Évaluation en cours'}
      data-flipped={orientation === 'b' ? '' : undefined}
      style={{ '--share': share } as CSSProperties}
    >
      <div className="eval__white" />
      {verdict && verdict.kind !== 'drawn' && (
        <span className="eval__label" data-side={whiteAhead ? 'w' : 'b'}>
          {label}
        </span>
      )}
    </div>
  );
}
