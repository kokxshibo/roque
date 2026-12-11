import { Chess } from 'chess.js';
import { START_FEN } from '../chess/board';
import { toPlayedMove } from '../game/store';
import type { PlayedMove } from '../game/types';
import type { Verdict } from '../engine/score';
import type { Variation } from './types';

/** Variante affichée sur l'échiquier, coup par coup, à la place de la partie. */
export interface LineView {
  title: string;
  /** Coups qui mènent à la position de départ : la partie, puis éventuellement une variante essayée. */
  base: PlayedMove[];
  /** Coup de la partie le plus proche, pour situer la variante sur la courbe. */
  startPly: number;
  startFen: string;
  frames: PlayedMove[];
  verdict: Verdict;
  /** Nombre de coups de la variante déjà joués sur l'échiquier. */
  step: number;
  /** La variante se termine-t-elle par un mat sur l'échiquier ? */
  mates: boolean;
}

export function openLine(
  title: string,
  base: readonly PlayedMove[],
  startPly: number,
  variation: Variation,
  startFen = base.at(-1)?.fen ?? START_FEN,
): LineView {
  const chess = new Chess(startFen);
  const frames = variation.moves.map((uci) => toPlayedMove(chess.move(uci), chess.isCheck()));
  return { title, base: [...base], startPly, startFen, frames, verdict: variation.verdict, step: 0, mates: chess.isCheckmate() };
}

export const lineFen = (line: LineView): string => line.frames[line.step - 1]?.fen ?? line.startFen;

/** Évaluation affichée pendant la variante : un mat se rapproche à chaque coup. */
export function lineVerdict(line: LineView): Verdict {
  const { verdict, frames, step, mates } = line;
  if (verdict.kind !== 'mate' || !mates) return verdict;
  if (step === frames.length) return { kind: 'mated', winner: verdict.value > 0 ? 'w' : 'b' };
  const moves = Math.ceil((frames.length - step) / 2);
  return { kind: 'mate', value: verdict.value > 0 ? moves : -moves };
}
