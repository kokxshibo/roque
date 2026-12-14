import type { Color, PieceSymbol, Square } from 'chess.js';
import { Chess } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  Pencil,
  RefreshCw,
  Search,
  Share2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { canCastle, EMPTY_FEN, fromFen, positionProblem, toFen, type CastlingRight, type EditablePosition } from '../analysis/position';
import { useEngineLines } from '../analysis/useEngineLines';
import { opposite, parsePieces, START_FEN } from '../chess/board';
import { frenchSan } from '../chess/notation';
import { analysisEngine, profiles } from '../game/services';
import { sounds } from '../game/sounds';
import type { Preferences } from '../game/storage';
import type { PlayedMove } from '../game/types';
import { variationSan } from '../review/explain';
import { playSquares, playUci } from '../review/explore';
import { share } from '../share';
import { Board } from './Board';
import { EvalBar } from './EvalBar';
import { freeMovable } from './movable';
import { Piece } from './Piece';
import { San, VerdictChip } from './ReviewPanel';
import { Segmented } from './Segmented';
import { Toggle } from './Settings';
import './AnalysisMode.css';

type Tool = { color: Color; type: PieceSymbol } | 'erase';

const PALETTE: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const PIECE_LABELS: Record<PieceSymbol, string> = { k: 'roi', q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion' };
const CASTLING: { right: CastlingRight; label: string }[] = [
  { right: 'K', label: 'Petit roque blanc' },
  { right: 'Q', label: 'Grand roque blanc' },
  { right: 'k', label: 'Petit roque noir' },
  { right: 'q', label: 'Grand roque noir' },
];

interface AnalysisModeProps {
  preferences: Preferences;
  initialFen: string;
}

/** Échiquier libre : on y place les pièces qu'on veut, puis Stockfish analyse en continu. */
export function AnalysisMode({ preferences, initialFen }: AnalysisModeProps) {
  const [root, setRoot] = useState(initialFen);
  const [line, setLine] = useState<PlayedMove[]>([]);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EditablePosition>(() => fromFen(initialFen));
  const [tool, setTool] = useState<Tool>({ color: 'w', type: 'q' });
  const [fenText, setFenText] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [shared, setShared] = useState<string | null>(null);

  const fen = editing ? toFen(draft) : (line[step - 1]?.fen ?? root);
  const problem = editing ? positionProblem(fen) : null;
  const engine = useEngineLines(analysisEngine, editing ? null : fen);
  const best = engine?.lines[0];

  useEffect(() => profiles.count('analyses'), []);

  // Flèches du clavier : on parcourt la variante jouée.
  useEffect(() => {
    if (editing) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest('input, textarea, [popover]')) return;
      const target = { ArrowLeft: step - 1, ArrowRight: step + 1, ArrowUp: 0, ArrowDown: line.length }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      setStep(Math.min(Math.max(target, 0), line.length));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editing, step, line.length]);

  const play = (move: PlayedMove) => {
    if (preferences.sound) sounds.move(move);
    if (line[step]?.uci === move.uci) setStep(step + 1);
    else {
      setLine([...line.slice(0, step), move]);
      setStep(step + 1);
    }
  };

  const startEditing = () => {
    setDraft(fromFen(fen));
    setFenText(null);
    setEditing(true);
  };

  const analyse = () => {
    if (problem) return;
    setRoot(fen);
    setLine([]);
    setStep(0);
    setEditing(false);
  };

  const edit = (change: (board: Map<Square, { color: Color; type: PieceSymbol }>) => void) => {
    const board = new Map(draft.board);
    change(board);
    setDraft({ ...draft, board });
    setFenText(null);
  };

  const place = (square: Square) =>
    edit((board) => {
      const current = board.get(square);
      if (tool === 'erase' || (current && current.color === tool.color && current.type === tool.type)) {
        board.delete(square);
        return;
      }
      // Un seul roi par couleur : poser un roi déplace celui qui existait.
      if (tool.type === 'k') {
        for (const [other, piece] of board) if (piece.type === 'k' && piece.color === tool.color) board.delete(other);
      }
      board.set(square, { ...tool });
    });

  const drop = (from: Square, to: Square | null) =>
    edit((board) => {
      const piece = board.get(from);
      board.delete(from);
      if (piece && to) board.set(to, piece);
    });

  const shareFen = async () => {
    const outcome = await share({ kind: 'position', fen }, 'Position à analyser sur Roque');
    if (outcome !== 'failed') profiles.count('shares');
    setShared(outcome === 'copied' ? 'Lien copié !' : outcome === 'shared' ? 'Lien partagé !' : 'Partage impossible');
  };
  useEffect(() => {
    if (!shared) return;
    const timer = setTimeout(() => setShared(null), 2200);
    return () => clearTimeout(timer);
  }, [shared]);

  const chess = useMemo(() => {
    const board = new Chess();
    board.load(fen, { skipValidation: true });
    return board;
  }, [fen]);
  const checkedKing =
    !editing && !problem && chess.isCheck()
      ? (parsePieces(fen).find((piece) => piece.type === 'k' && piece.color === chess.turn())?.square ?? null)
      : null;
  const orientation: Color = flipped ? 'b' : 'w';
  const bestMove = !editing && best?.moves[0] ? best.moves[0] : null;
  const verdict = editing ? null : chess.isCheckmate() ? { kind: 'mated' as const, winner: opposite(chess.turn()) } : (best?.score ?? null);

  return (
    <>
      <main className="stage">
        <div className="player analysis-bar">
          <p>
            <strong>{editing ? 'Modification de la position' : chess.turn() === 'w' ? 'Les blancs jouent' : 'Les noirs jouent'}</strong>
            {!editing && engine && engine.depth > 0 && <span> · profondeur {engine.depth}</span>}
          </p>
        </div>
        <div className="stage__board">
          <EvalBar verdict={verdict} orientation={orientation} />
          <div className="stage__frame">
            <Board
              fen={fen}
              orientation={orientation}
              lastMove={editing ? null : (line[step - 1] ?? null)}
              checkedKing={checkedKing}
              fallenKing={!editing && chess.isCheckmate() ? chess.turn() : null}
              movable={editing ? null : freeMovable(fen)}
              premove={null}
              arrows={bestMove ? [{ from: bestMove.slice(0, 2) as Square, to: bestMove.slice(2, 4) as Square, kind: 'best' }] : []}
              showTargets={preferences.legalMoves}
              onMove={(from, to, promotion) => {
                const move = playSquares(fen, from, to, promotion);
                if (move) play(move);
              }}
              onCancelPremove={() => undefined}
              onIdlePress={() => undefined}
              editor={editing ? { onSquare: place, onDrop: drop } : null}
            />
          </div>
        </div>
        <div className="player analysis-bar">
          <p>{editing ? 'Glisse une pièce hors de l’échiquier pour la retirer.' : 'Joue des coups pour les deux camps : le moteur suit.'}</p>
        </div>
      </main>
      <aside className="panel">
        <div className="analysis">
          <h1 className="analysis__title">Analyse</h1>
          <Segmented
            legend="Mode"
            hideLegend
            options={[
              { value: false, label: 'Analyser' },
              { value: true, label: 'Modifier' },
            ]}
            value={editing}
            onChange={(next) => (next ? startEditing() : analyse())}
          />
          {editing ? (
            <div className="analysis__body">
              <div className="palette" role="radiogroup" aria-label="Pièce à poser">
                {(['w', 'b'] as const).map((color) =>
                  PALETTE.map((type) => {
                    const active = tool !== 'erase' && tool.color === color && tool.type === type;
                    return (
                      <button
                        key={color + type}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`${PIECE_LABELS[type]} ${color === 'w' ? 'blanc' : 'noir'}`}
                        className="palette__piece"
                        data-color={color}
                        onClick={() => setTool({ color, type })}
                      >
                        <Piece type={type} color={color} />
                      </button>
                    );
                  }),
                )}
                <button
                  type="button"
                  role="radio"
                  aria-checked={tool === 'erase'}
                  aria-label="Gomme"
                  title="Gomme"
                  className="palette__piece palette__erase"
                  onClick={() => setTool('erase')}
                >
                  <Eraser size={20} />
                </button>
              </div>
              <Segmented
                legend="Au trait"
                options={[
                  { value: 'w' as Color, label: 'Blancs' },
                  { value: 'b' as Color, label: 'Noirs' },
                ]}
                value={draft.turn}
                onChange={(turn) => setDraft({ ...draft, turn })}
              />
              <div className="analysis__castling">
                {CASTLING.map(({ right, label }) => (
                  <Toggle
                    key={right}
                    checked={draft.castling[right] && canCastle(draft, right)}
                    onChange={(checked) => setDraft({ ...draft, castling: { ...draft.castling, [right]: checked } })}
                  >
                    <span style={{ opacity: canCastle(draft, right) ? 1 : 0.45 } as CSSProperties}>{label}</span>
                  </Toggle>
                ))}
              </div>
              <div className="analysis__row">
                <button type="button" className="button" onClick={() => setDraft(fromFen(START_FEN))}>
                  Position de départ
                </button>
                <button type="button" className="button" onClick={() => setDraft(fromFen(EMPTY_FEN))}>
                  Vider
                </button>
              </div>
              <label className="analysis__fen">
                <span>FEN</span>
                <input
                  type="text"
                  spellCheck={false}
                  value={fenText ?? fen}
                  onChange={(event) => {
                    const text = event.target.value;
                    setFenText(text);
                    try {
                      if (text.trim().split(/\s+/).length >= 2) setDraft(fromFen(text.trim()));
                    } catch {
                      /* FEN incomplète : on attend la suite de la saisie. */
                    }
                  }}
                />
              </label>
              <p className="analysis__status" data-ok={problem ? undefined : ''}>
                {problem ?? 'Position valide.'}
              </p>
              <button type="button" className="button button--primary" disabled={problem !== null} onClick={analyse}>
                <Search size={18} /> Analyser cette position
              </button>
            </div>
          ) : (
            <div className="analysis__body">
              <section className="coach">
                <p className="choices__title">Meilleures suites</p>
                {engine && engine.lines.length ? (
                  <ol className="choices">
                    {engine.lines.map((choice) => {
                      const sans = variationSan(fen, choice.moves.slice(0, 8));
                      return (
                        <li key={choice.moves[0]}>
                          <button type="button" title="Jouer ce coup" onClick={() => {
                            const move = playUci(fen, choice.moves[0]!);
                            if (move) play(move);
                          }}>
                            <VerdictChip verdict={choice.score} />
                            <span className="choices__line">
                              <strong>
                                <San san={sans[0]!} />
                              </strong>{' '}
                              {sans.slice(1).map(frenchSan).join(' ')}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="coach__waiting">{chess.isGameOver() ? 'La partie est terminée dans cette position.' : 'Stockfish réfléchit…'}</p>
                )}
              </section>
              {line.length > 0 && (
                <ol className="line__moves" aria-label="Coups joués">
                  {line.map((move, i) => (
                    <li key={i}>
                      <button type="button" aria-current={step === i + 1 ? 'step' : undefined} onClick={() => setStep(i + 1)}>
                        {(move.color === 'w' || i === 0) && (
                          <span className="line__number">
                            {moveNumber(root, i)}
                            {move.color === 'w' ? '.' : '…'}
                          </span>
                        )}
                        <San san={move.san} />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              <div className="game__navigation">
                <Nav label="Position de départ" disabled={step === 0} onClick={() => setStep(0)}>
                  <ChevronFirst />
                </Nav>
                <Nav label="Coup précédent" disabled={step === 0} onClick={() => setStep(step - 1)}>
                  <ChevronLeft />
                </Nav>
                <Nav label="Coup suivant" disabled={step === line.length} onClick={() => setStep(step + 1)}>
                  <ChevronRight />
                </Nav>
                <Nav label="Dernier coup" disabled={step === line.length} onClick={() => setStep(line.length)}>
                  <ChevronLast />
                </Nav>
                <Nav label="Retourner l’échiquier" onClick={() => setFlipped(!flipped)}>
                  <RefreshCw />
                </Nav>
              </div>
              <div className="analysis__row">
                <button type="button" className="button" onClick={() => void shareFen()}>
                  <Share2 size={17} /> {shared ?? 'Partager'}
                </button>
                <button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(fen)}>
                  <Copy size={17} /> Copier la FEN
                </button>
              </div>
              <button type="button" className="button" onClick={startEditing}>
                <Pencil size={17} /> Modifier la position
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function moveNumber(fen: string, index: number): number {
  const [, turn, , , , full] = fen.split(' ');
  return Number(full ?? 1) + Math.floor((index + (turn === 'b' ? 1 : 0)) / 2);
}

function Nav({ label, children, ...props }: { label: string; children: React.ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="icon-button" aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}
