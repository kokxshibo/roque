import type { PieceSymbol } from 'chess.js';
import { toCoords, type PlacedPiece } from './board';

/**
 * Une pièce suivie garde la même identité d'une position à l'autre : c'est ce qui
 * permet au DOM de la faire glisser au lieu de la recréer sur sa nouvelle case.
 */
export interface TrackedPiece extends PlacedPiece {
  id: number;
  /** Type avant promotion, pour n'afficher la nouvelle pièce qu'à l'arrivée. */
  promotedFrom?: PieceSymbol;
}

export interface TrackedBoard {
  pieces: TrackedPiece[];
  /** Pièces qui viennent de quitter l'échiquier, à faire disparaître en douceur. */
  leaving: TrackedPiece[];
  nextId: number;
}

const sameKind = (a: PlacedPiece, b: PlacedPiece) => a.color === b.color && a.type === b.type;

function distance(a: PlacedPiece, b: PlacedPiece): number {
  const from = toCoords(a.square, 'w');
  const to = toCoords(b.square, 'w');
  return (from.col - to.col) ** 2 + (from.row - to.row) ** 2;
}

function takeNearest(
  pool: TrackedPiece[],
  target: PlacedPiece,
  accepts: (piece: TrackedPiece) => boolean,
): TrackedPiece | undefined {
  let best = -1;
  let bestDistance = Infinity;
  pool.forEach((piece, index) => {
    if (!accepts(piece)) return;
    const d = distance(piece, target);
    if (d < bestDistance) [best, bestDistance] = [index, d];
  });
  return best === -1 ? undefined : pool.splice(best, 1)[0];
}

export function createBoard(position: PlacedPiece[]): TrackedBoard {
  return {
    pieces: position.map((piece, id) => ({ ...piece, id })),
    leaving: [],
    nextId: position.length,
  };
}

/** Fait correspondre les pièces de l'ancienne position avec celles de la nouvelle. */
export function reconcile(previous: TrackedBoard, position: PlacedPiece[]): TrackedBoard {
  const occupants = new Map(previous.pieces.map((piece) => [piece.square, piece]));
  const pieces: TrackedPiece[] = [];
  const arrivals: PlacedPiece[] = [];

  for (const target of position) {
    const occupant = occupants.get(target.square);
    if (occupant && sameKind(occupant, target)) {
      occupants.delete(target.square);
      pieces.push({ ...target, id: occupant.id });
    } else {
      arrivals.push(target);
    }
  }

  const pool = [...occupants.values()];
  const unmatched = arrivals.filter((target) => {
    const source = takeNearest(pool, target, (piece) => sameKind(piece, target));
    if (source) pieces.push({ ...target, id: source.id });
    return !source;
  });

  let nextId = previous.nextId;
  for (const target of unmatched) {
    // Il ne reste que les promotions (pion → pièce) et leur annulation (pièce → pion).
    const pawn = takeNearest(
      pool,
      target,
      (piece) =>
        piece.color === target.color &&
        (piece.type === 'p') !== (target.type === 'p') &&
        Math.abs(toCoords(piece.square, 'w').col - toCoords(target.square, 'w').col) <= 1,
    );
    if (!pawn) pieces.push({ ...target, id: nextId++ });
    else if (pawn.type === 'p') pieces.push({ ...target, id: pawn.id, promotedFrom: 'p' });
    else pieces.push({ ...target, id: pawn.id });
  }

  // Ordre stable : réordonner les nœuds du DOM interromprait les transitions en cours.
  pieces.sort((a, b) => a.id - b.id);
  return { pieces, leaving: pool, nextId };
}
