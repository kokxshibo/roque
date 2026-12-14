import type { Color, PieceSymbol, Square } from 'chess.js';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { FILES, parsePieces, toCoords, toSquare, type PlacedPiece } from '../chess/board';
import { pieceName } from '../chess/notation';
import { createBoard, reconcile, type TrackedPiece } from '../chess/tracking';
import type { SquarePair } from '../game/types';
import type { Grade } from '../review/types';
import { Arrow, type ArrowKind } from './Arrow';
import { GradeIcon } from './GradeIcon';
import { Piece } from './Piece';
import { PromotionPicker } from './PromotionPicker';
import './Board.css';

export interface Target {
  to: Square;
  capture: boolean;
  promotion: boolean;
}

export interface Movable {
  color: Color;
  /** `premove` : le coup est mis en attente pendant que l'adversaire réfléchit. */
  mode: 'move' | 'premove';
  targets: (from: Square) => Target[];
}

interface BoardProps {
  fen: string;
  orientation: Color;
  lastMove: SquarePair | null;
  checkedKing: Square | null;
  fallenKing: Color | null;
  movable: Movable | null;
  premove: SquarePair | null;
  /** Flèches posées par l'application : indice, meilleur coup, menace. */
  arrows: readonly (SquarePair & { kind: ArrowKind })[];
  /** Note du dernier coup, affichée en pastille sur sa case d'arrivée. */
  grade?: Grade | null;
  /** Case à signaler, pour un indice. */
  hintSquare?: Square | null;
  showTargets: boolean;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  onCancelPremove: () => void;
  /** Appui sur l'échiquier alors qu'aucune pièce n'est jouable. */
  onIdlePress: () => void;
  /** Mode éditeur : toutes les pièces se déplacent librement, et se retirent en les sortant de l'échiquier. */
  editor?: {
    onSquare: (square: Square) => void;
    onDrop: (from: Square, to: Square | null) => void;
  } | null;
}

interface Drag {
  pointerId: number;
  from: Square;
  element: HTMLElement;
  bounds: DOMRect;
  start: { x: number; y: number };
  wasSelected: boolean;
  moved: boolean;
  touch: boolean;
  /** Glissé de l'éditeur de position, sans règles. */
  editing: boolean;
}

interface Annotations {
  arrows: SquarePair[];
  circles: Square[];
}

const NO_ANNOTATIONS: Annotations = { arrows: [], circles: [] };
const DRAG_THRESHOLD = 4;

function place(square: Square, orientation: Color): string {
  const { col, row } = toCoords(square, orientation);
  return `translate(${col * 100}%, ${row * 100}%)`;
}

/** Garde l'identité des pièces d'une position à l'autre, pour qu'elles glissent au lieu de sauter. */
function useTrackedPieces(position: PlacedPiece[], key: string) {
  const [tracked, setTracked] = useState(() => ({ key, board: createBoard(position) }));
  if (tracked.key === key) return tracked.board;
  const next = { key, board: reconcile(tracked.board, position) };
  setTracked(next);
  return next.board;
}

export function Board({
  fen,
  orientation,
  lastMove,
  checkedKing,
  fallenKing,
  movable,
  premove,
  arrows,
  grade,
  hintSquare,
  showTargets,
  onMove,
  onCancelPremove,
  onIdlePress,
  editor,
}: BoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const annotationStart = useRef<Square | null>(null);
  const [selectedSquare, setSelected] = useState<Square | null>(null);
  const [hovered, setHovered] = useState<Square | null>(null);
  const [cursor, setCursor] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<(SquarePair & { fen: string }) | null>(null);
  const [annotated, setAnnotated] = useState({ fen, ...NO_ANNOTATIONS });

  // Ces états ne valent que pour la position où ils ont été créés.
  const pendingPromotion = promotion?.fen === fen && movable?.mode === 'move' ? promotion : null;
  const annotations = annotated.fen === fen ? annotated : NO_ANNOTATIONS;

  const position = parsePieces(fen);
  const pieceAt = (square: Square | null) => position.find((piece) => piece.square === square);
  const selected = movable && pieceAt(selectedSquare)?.color === movable.color ? selectedSquare : null;
  const targets = selected && movable ? movable.targets(selected) : [];

  // Pendant le choix de la promotion, le pion est déjà posé sur la dernière rangée.
  const displayed = pendingPromotion
    ? position
        .filter((piece) => piece.square !== pendingPromotion.to)
        .map((piece) => (piece.square === pendingPromotion.from ? { ...piece, square: pendingPromotion.to } : piece))
    : position;
  const tracked = useTrackedPieces(displayed, `${fen}|${pendingPromotion?.to ?? ''}`);
  const leaving = new Set(tracked.leaving);
  const pieces = [...tracked.pieces, ...tracked.leaving].sort((a, b) => a.id - b.id);

  const squareAt = (bounds: DOMRect, x: number, y: number): Square | null =>
    toSquare(
      {
        col: Math.floor(((x - bounds.left) / bounds.width) * 8),
        row: Math.floor(((y - bounds.top) / bounds.height) * 8),
      },
      orientation,
    );

  const attempt = (from: Square, to: Square): boolean => {
    const target = movable?.targets(from).find((candidate) => candidate.to === to);
    if (!movable || !target) return false;
    setSelected(null);
    if (target.promotion && movable.mode === 'move') setPromotion({ from, to, fen });
    else onMove(from, to);
    return true;
  };

  const endDrag = () => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    setHovered(null);
    delete current.element.dataset.dragging;
    // La pièce repart de l'endroit où elle a été lâchée : React fixera la case d'arrivée si le coup est joué.
    current.element.style.transform = place(current.from, orientation);
  };

  /** Appui sur une case, à la souris, au doigt ou au clavier. Renvoie vrai si un coup est parti. */
  const pressSquare = (square: Square): boolean => {
    const own = pieceAt(square)?.color === movable?.color;
    if (selected && selected !== square && !(own && movable?.mode === 'premove') && attempt(selected, square)) {
      return true;
    }
    setSelected(own ? square : null);
    return false;
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const square = squareAt(bounds, event.clientX, event.clientY);
    if (!square) return;
    event.preventDefault();

    if (event.button === 2) {
      if (drag.current) endDrag();
      else annotationStart.current = square;
      return;
    }
    if (event.button !== 0 || drag.current) return;

    setAnnotated({ fen, ...NO_ANNOTATIONS });
    setCursor(null);
    if (editor) {
      const piece = pieceAt(square) && event.currentTarget.querySelector<HTMLElement>(`[data-square="${square}"]`);
      if (!piece) return editor.onSquare(square);
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {
        pointerId: event.pointerId,
        from: square,
        element: piece,
        bounds,
        start: { x: event.clientX, y: event.clientY },
        wasSelected: false,
        moved: false,
        touch: event.pointerType === 'touch',
        editing: true,
      };
      return;
    }
    if (!movable) return onIdlePress();
    if (premove) onCancelPremove();

    const wasSelected = selected === square;
    if (pressSquare(square) || pieceAt(square)?.color !== movable.color) return;
    const element = event.currentTarget.querySelector<HTMLElement>(`[data-square="${square}"]`);
    if (!element) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      from: square,
      element,
      bounds,
      start: { x: event.clientX, y: event.clientY },
      wasSelected,
      moved: false,
      touch: event.pointerType === 'touch',
      editing: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const { bounds, start, element } = current;
    if (!current.moved) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
      current.moved = true;
      element.dataset.dragging = current.touch ? 'touch' : 'mouse';
    }
    // Écriture directe dans le DOM : la pièce suit le pointeur sans attendre un rendu React.
    const size = bounds.width / 8;
    const x = event.clientX - bounds.left - size / 2;
    const y = event.clientY - bounds.top - size / 2;
    element.style.transform = `translate(${x}px, ${y}px)`;
    setHovered(squareAt(bounds, event.clientX, event.clientY));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const square = squareAt(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
    if (event.button === 2) {
      const from = annotationStart.current;
      annotationStart.current = null;
      if (from && square) setAnnotated({ fen, ...toggleAnnotation(annotations, from, square) });
      return;
    }
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    endDrag();
    if (current.editing) {
      // Un simple appui sur une pièce agit comme sur une case ; un glissé hors de l'échiquier la retire.
      if (!current.moved) editor?.onSquare(current.from);
      else if (square !== current.from) editor?.onDrop(current.from, square);
      return;
    }
    if (!current.moved) {
      if (current.wasSelected) setSelected(null);
    } else if (square !== current.from) {
      if (!square || !attempt(current.from, square)) setSelected(null);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = steps[event.key];
    if (step) {
      const { col, row } = cursor ? toCoords(cursor, orientation) : { col: 4, row: 6 };
      const next = cursor ? { col: col + step[0], row: row + step[1] } : { col, row };
      setCursor(toSquare(next, orientation) ?? cursor);
    } else if ((event.key === 'Enter' || event.key === ' ') && cursor) {
      if (movable) pressSquare(cursor);
      else onIdlePress();
    } else if (event.key === 'Escape') {
      setSelected(null);
      onCancelPremove();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  // Le menu contextuel gênerait les flèches tracées au clic droit.
  useEffect(() => {
    const board = boardRef.current!;
    const prevent = (event: Event) => event.preventDefault();
    board.addEventListener('contextmenu', prevent);
    return () => board.removeEventListener('contextmenu', prevent);
  }, []);

  const mark = (square: Square | null | undefined, kind: string, tone?: Grade | null) =>
    square && (
      <div
        key={`${kind}-${square}`}
        className={`board__mark board__mark--${kind}`}
        data-grade={tone ?? undefined}
        style={{ transform: place(square, orientation) }}
      />
    );

  const cursorPiece = pieceAt(cursor);

  return (
    <div
      ref={boardRef}
      className="board"
      data-interactive={movable || editor ? '' : undefined}
      tabIndex={0}
      role="application"
      aria-label="Échiquier. Flèches pour se déplacer, Entrée pour choisir une pièce puis sa case d’arrivée."
      // Sans focus à la souris, les flèches du clavier restent dédiées à la relecture.
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
      onBlur={() => setCursor(null)}
    >
      <Coordinates orientation={orientation} />

      {mark(lastMove?.from, 'last', grade)}
      {mark(lastMove?.to, 'last', grade)}
      {mark(selected, 'selected')}
      {mark(premove?.from, 'premove')}
      {mark(premove?.to, 'premove')}
      {mark(checkedKing, 'check')}
      {mark(hintSquare, 'hint')}
      {annotations.circles.map((square) => mark(square, 'circle'))}
      {hovered && targets.some(({ to }) => to === hovered) && mark(hovered, 'hover')}
      {mark(cursor, 'cursor')}

      {pieces.map((piece) => (
        <BoardPiece
          key={piece.id}
          piece={piece}
          transform={place(piece.square, orientation)}
          leaving={leaving.has(piece)}
          raised={piece.square === lastMove?.to}
          fallen={piece.type === 'k' && piece.color === fallenKing}
          grabbable={editor ? true : piece.color === movable?.color}
        />
      ))}

      {showTargets &&
        targets.map(({ to, capture }) => (
          <div
            key={to}
            className={`board__target${capture ? ' board__target--capture' : ''}`}
            style={{ transform: place(to, orientation) }}
          />
        ))}

      <svg className="board__arrows" viewBox="0 0 8 8" aria-hidden="true">
        {arrows.map((arrow) => (
          <Arrow key={arrow.kind + arrow.from + arrow.to} {...arrow} orientation={orientation} />
        ))}
        {annotations.arrows.map((arrow) => (
          <Arrow key={arrow.from + arrow.to} {...arrow} orientation={orientation} kind="user" />
        ))}
      </svg>

      {grade && lastMove && (
        <div key={lastMove.to + grade} className="board__badge" style={{ transform: place(lastMove.to, orientation) }}>
          <GradeIcon grade={grade} size={26} />
        </div>
      )}

      {pendingPromotion && movable && (
        <PromotionPicker
          color={movable.color}
          coords={toCoords(pendingPromotion.to, orientation)}
          onPick={(type) => {
            onMove(pendingPromotion.from, pendingPromotion.to, type);
            setPromotion(null);
          }}
          onCancel={() => setPromotion(null)}
        />
      )}

      <span className="visually-hidden" aria-live="assertive">
        {cursor && `${cursor}${cursorPiece ? `, ${pieceName(cursorPiece.type)} ${cursorPiece.color === 'w' ? 'blanc' : 'noir'}` : ', vide'}${cursor === selected ? ', sélectionné' : ''}`}
      </span>
    </div>
  );
}

function toggleAnnotation({ arrows, circles }: Annotations, from: Square, to: Square): Annotations {
  if (from === to) {
    return {
      arrows,
      circles: circles.includes(to) ? circles.filter((square) => square !== to) : [...circles, to],
    };
  }
  const others = arrows.filter((arrow) => arrow.from !== from || arrow.to !== to);
  return { arrows: others.length < arrows.length ? others : [...arrows, { from, to }], circles };
}

interface BoardPieceProps {
  piece: TrackedPiece;
  transform: string;
  leaving: boolean;
  raised: boolean;
  fallen: boolean;
  grabbable: boolean;
}

function BoardPiece({ piece, transform, leaving, raised, fallen, grabbable }: BoardPieceProps) {
  const classes = [
    'board__piece',
    leaving && 'board__piece--leaving',
    raised && 'board__piece--raised',
    fallen && 'board__piece--fallen',
    grabbable && 'board__piece--grabbable',
  ];
  return (
    <div
      className={classes.filter(Boolean).join(' ')}
      data-square={leaving ? undefined : piece.square}
      style={{ transform }}
    >
      <div className="board__body">
        {piece.promotedFrom && (
          <div className="board__pawn">
            <Piece type={piece.promotedFrom} color={piece.color} />
          </div>
        )}
        <div key={piece.type} className={piece.promotedFrom ? 'board__promoted' : undefined}>
          <Piece type={piece.type} color={piece.color} />
        </div>
      </div>
    </div>
  );
}

function Coordinates({ orientation }: { orientation: Color }) {
  const order = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  return (
    <div className="board__coordinates" aria-hidden="true">
      {order.map((file, col) => (
        <span key={FILES[file]} className="board__file" style={{ left: `${col * 12.5}%` }} data-dark={col % 2 === 0 ? '' : undefined}>
          {FILES[file]}
        </span>
      ))}
      {order.map((index, row) => (
        <span key={index} className="board__rank" style={{ top: `${row * 12.5}%` }} data-dark={row % 2 === 1 ? '' : undefined}>
          {8 - index}
        </span>
      ))}
    </div>
  );
}
