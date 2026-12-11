import type { Square } from 'chess.js';
import { History } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { opposite, parsePieces, turnOf } from './chess/board';
import { speakMove } from './chess/notation';
import { premoveTargets } from './chess/premove';
import type { ArrowKind } from './components/Arrow';
import { Avatar, PlayerAvatar } from './components/Avatar';
import { Board, type Movable, type Target } from './components/Board';
import { EvalBar } from './components/EvalBar';
import { GamePanel } from './components/GamePanel';
import { HistoryPanel } from './components/HistoryPanel';
import { PieceSprite } from './components/Piece';
import { PlayerBar } from './components/PlayerBar';
import { ResultDialog } from './components/ResultDialog';
import { ReviewPanel, type ReviewView } from './components/ReviewPanel';
import { Settings } from './components/Settings';
import { SetupPanel } from './components/SetupPanel';
import { opponentFor } from './engine/levels';
import type { Verdict } from './engine/score';
import { loadHistory, type ArchivedGame } from './game/history';
import { useEvaluation, useGameSounds, usePreferences } from './game/hooks';
import { analyst, reviews, store } from './game/services';
import { sounds } from './game/sounds';
import { fenAt, isLive, isPlayerTurn } from './game/store';
import type { GameSnapshot, PlayedMove, SquarePair } from './game/types';
import { lineFen, lineVerdict, openLine, type LineView } from './review/line';
import type { GameReview, Grade } from './review/types';
import './styles/app.css';

/** Un bilan n'a de sens qu'avec au moins un coup de chaque camp. */
const MIN_REVIEW_PLIES = 2;
/** Notes pour lesquelles on montre le meilleur coup et la punition sur l'échiquier. */
const FLAWED = new Set<Grade>(['inaccuracy', 'mistake', 'miss', 'blunder']);

type PanelView = 'game' | 'review' | 'history';

/** Pièces que le joueur peut toucher, et où elles peuvent aller. */
function movableFor(game: GameSnapshot): Movable | null {
  if (game.phase !== 'playing' || !isLive(game)) return null;
  const color = game.playerColor;
  if (!isPlayerTurn(game)) {
    const fen = fenAt(game, game.moves.length);
    return {
      color,
      mode: 'premove',
      targets: (from) => premoveTargets(fen, from).map((to) => ({ to, capture: false, promotion: false })),
    };
  }
  const bySquare = new Map<Square, Map<Square, Target>>();
  for (const move of store.legalMoves()) {
    const targets = bySquare.get(move.from) ?? new Map<Square, Target>();
    targets.set(move.to, { to: move.to, capture: Boolean(move.captured), promotion: Boolean(move.promotion) });
    bySquare.set(move.from, targets);
  }
  return { color, mode: 'move', targets: (from) => [...(bySquare.get(from)?.values() ?? [])] };
}

/** Un mat ou un pat sur l'échiquier se passe d'analyse. */
function finalVerdict({ result, moves, viewPly }: GameSnapshot): Verdict | null {
  if (!result || viewPly !== moves.length) return null;
  if (result.reason === 'checkmate' && result.winner) return { kind: 'mated', winner: result.winner };
  return result.reason === 'stalemate' ? { kind: 'drawn' } : null;
}

const toArrow = (uci: string | undefined, kind: ArrowKind) =>
  uci ? [{ from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, kind }] : [];

/** Meilleur coup (vert) et punition (rouge) d'un coup raté. */
function reviewArrows(review: GameReview, ply: number): (SquarePair & { kind: ArrowKind })[] {
  const grade = review.grades[ply - 1];
  if (!grade || !FLAWED.has(grade)) return [];
  return [
    ...toArrow(review.positions[ply - 1]!.choices[0]?.moves[0], 'best'),
    ...toArrow(review.positions[ply]!.choices[0]?.moves[0], 'threat'),
  ];
}

export function App() {
  const game = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const reviewState = useSyncExternalStore(reviews.subscribe, reviews.getSnapshot);
  const [preferences, updatePreferences] = usePreferences();
  const [flipped, setFlipped] = useState(false);
  /** Partie dont la fiche de résultat a été fermée (ou n'a pas lieu d'être, pour une partie archivée). */
  const [resultSeenFor, setResultSeenFor] = useState('');
  const [chosenPanel, setPanel] = useState<PanelView>('game');
  /** Partie dont le bilan est ouvert : une revanche ou une autre partie referme le bilan. */
  const [reviewFor, setReviewFor] = useState('');
  const [reviewView, setReviewView] = useState<ReviewView>('summary');
  const [line, setLine] = useState<LineView | null>(null);
  const [history, setHistory] = useState<ArchivedGame[]>([]);
  const lineRef = useRef(line);
  lineRef.current = line;

  const { phase, playerColor, moves, viewPly, result, setup } = game;
  const panel: PanelView = chosenPanel === 'review' && reviewFor !== game.id ? 'game' : chosenPanel;
  const live = isLive(game);
  const review = reviewState.status === 'done' && reviewState.gameId === game.id ? reviewState.review : null;
  const reviewing = panel === 'review' && review !== null;
  const canReview = phase === 'over' && moves.length >= MIN_REVIEW_PLIES;

  // En variante, l'échiquier montre la suite proposée à la place de la partie.
  const shownMoves = useMemo(
    () => (line ? [...moves.slice(0, line.startPly), ...line.frames.slice(0, line.step)] : moves.slice(0, viewPly)),
    [moves, viewPly, line],
  );
  const fen = line ? lineFen(line) : fenAt(game, viewPly);
  const lastMove: PlayedMove | null = shownMoves.at(-1) ?? null;
  const orientation = flipped ? opposite(playerColor) : playerColor;
  const opponent = opponentFor(setup.elo);
  // La pendule et les messages ne changent rien aux coups possibles.
  const movable = useMemo(() => movableFor(game), [phase, live, playerColor, moves]);

  const ended = line ? null : finalVerdict(game);
  const analysing =
    preferences.evalBar &&
    phase !== 'setup' &&
    !reviewing &&
    !ended &&
    game.hintStatus === 'idle' &&
    game.drawOffer !== 'pending' &&
    reviewState.status !== 'running';
  const evaluated = useEvaluation(analyst, fen, analysing);
  const verdict: Verdict | null = reviewing
    ? line
      ? lineVerdict(line)
      : review.positions[viewPly]!.verdict
    : (ended ?? evaluated);
  const showEval = preferences.evalBar || reviewing;
  useGameSounds(game, preferences.sound);

  useEffect(() => setFlipped(false), [phase === 'setup', playerColor]);
  useEffect(() => setLine(null), [game.id]);
  // Une analyse en cours n'a plus lieu d'être quand on passe à une autre partie.
  useEffect(() => {
    if (reviewState.status === 'running' && reviewState.gameId !== game.id) reviews.cancel();
  }, [game.id, reviewState]);

  const goTo = (ply: number) => {
    setLine(null);
    store.goTo(ply);
  };

  const stepLine = (step: number) => {
    const current = lineRef.current;
    if (!current) return;
    const next = Math.min(Math.max(step, 0), current.frames.length);
    if (preferences.sound && next === current.step + 1) sounds.move(current.frames[next - 1]!);
    else if (preferences.sound && next !== current.step) sounds.step();
    setLine({ ...current, step: next });
  };

  const openReview = () => {
    setResultSeenFor(store.getSnapshot().id);
    setReviewFor(store.getSnapshot().id);
    setPanel('review');
    setReviewView('summary');
    void reviews.start(store.getSnapshot());
  };

  const openArchived = (archived: ArchivedGame) => {
    if (!store.load(archived)) return;
    setResultSeenFor(archived.id);
    setReviewFor(archived.id);
    setPanel('review');
    setReviewView('summary');
    void reviews.start(store.getSnapshot());
  };

  const showLine = (title: string, startPly: number, variation: GameReview['positions'][number]['choices'][number]) => {
    setLine(openLine(title, startPly, fenAt(store.getSnapshot(), startPly), variation));
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest('input, [role="dialog"], [popover]')) return;
      const current = lineRef.current;
      if (current) {
        const steps: Record<string, number> = {
          ArrowLeft: current.step - 1,
          ArrowRight: current.step + 1,
          ArrowUp: 0,
          ArrowDown: current.frames.length,
        };
        if (event.key === 'Escape') setLine(null);
        else if (event.key in steps) stepLine(steps[event.key]!);
        else return;
        event.preventDefault();
        return;
      }
      const { viewPly: ply, moves: played, phase: now } = store.getSnapshot();
      if (now === 'setup') return;
      const destinations: Record<string, number> = {
        ArrowLeft: ply - 1,
        ArrowRight: ply + 1,
        ArrowUp: 0,
        ArrowDown: played.length,
      };
      if (event.key === 'f') setFlipped((value) => !value);
      else if (event.key in destinations) store.goTo(destinations[event.key]!);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [preferences.sound]);

  const checkedKing = lastMove?.check
    ? (parsePieces(fen).find((piece) => piece.type === 'k' && piece.color === turnOf(fen))?.square ?? null)
    : null;

  const arrows = reviewing
    ? line
      ? []
      : reviewArrows(review, viewPly)
    : live && game.hint
      ? [{ ...game.hint, kind: 'hint' as const }]
      : [];

  const opponentBar = (
    <PlayerBar
      key="opponent"
      name={opponent.name}
      detail={String(setup.elo)}
      avatar={<Avatar opponent={opponent} size={40} />}
      color={opposite(playerColor)}
      moves={shownMoves}
      fen={fen}
      clock={game.clock}
      thinking={game.botStatus === 'thinking'}
    />
  );
  const playerBar = (
    <PlayerBar
      key="player"
      name="Toi"
      avatar={<PlayerAvatar size={40} />}
      color={playerColor}
      moves={shownMoves}
      fen={fen}
      clock={game.clock}
    />
  );
  const bars = flipped ? [playerBar, opponentBar] : [opponentBar, playerBar];

  let panelContent;
  if (panel === 'history') {
    panelContent = <HistoryPanel games={history} onOpen={openArchived} onClose={() => setPanel('game')} />;
  } else if (phase === 'setup') {
    panelContent = (
      <SetupPanel setup={setup} onChange={(changes) => store.configure(changes)} onStart={() => store.start()} />
    );
  } else if (panel === 'review' && phase === 'over') {
    panelContent = (
      <ReviewPanel
        game={game}
        state={reviewState.status !== 'idle' && reviewState.gameId === game.id ? reviewState : { status: 'idle' }}
        view={reviewView}
        line={line}
        onView={setReviewView}
        onGoTo={goTo}
        onShowLine={showLine}
        onLineStep={stepLine}
        onCloseLine={() => setLine(null)}
        onRetry={() => void reviews.start(store.getSnapshot())}
        onLeave={() => {
          setLine(null);
          setPanel('game');
        }}
        onFlip={() => setFlipped(!flipped)}
      />
    );
  } else {
    panelContent = (
      <GamePanel
        game={game}
        store={store}
        onFlip={() => setFlipped(!flipped)}
        onReview={canReview ? openReview : undefined}
      />
    );
  }

  return (
    <div className="app" data-phase={phase} data-eval={showEval ? '' : undefined}>
      <PieceSprite />

      <header className="masthead">
        <span className="wordmark">
          <svg viewBox="0 0 45 45" aria-hidden="true">
            <use href="#piece-br" />
          </svg>
          Roque
        </span>
        <div className="masthead__tools">
          {phase !== 'playing' && (
            <button
              type="button"
              className="icon-button"
              aria-label="Tes parties"
              title="Tes parties"
              aria-pressed={panel === 'history'}
              onClick={() => {
                setHistory(loadHistory());
                setPanel(panel === 'history' ? 'game' : 'history');
              }}
            >
              <History size={21} />
            </button>
          )}
          <Settings preferences={preferences} onChange={updatePreferences} />
        </div>
      </header>

      <main className="stage">
        {bars[0]}
        <div className="stage__board">
          {showEval && <EvalBar verdict={verdict} orientation={orientation} />}
          <div className="stage__frame">
            <Board
              fen={fen}
              orientation={orientation}
              lastMove={lastMove}
              checkedKing={checkedKing}
              fallenKing={live && !line && result?.winner ? opposite(result.winner) : null}
              movable={line ? null : movable}
              premove={live ? game.premove : null}
              arrows={arrows}
              grade={reviewing && !line && viewPly > 0 ? review.grades[viewPly - 1] : null}
              showTargets={preferences.legalMoves}
              onMove={(from, to, promotion) => {
                if (isPlayerTurn(game)) store.play(from, to, promotion);
                else store.setPremove(from, to);
              }}
              onCancelPremove={() => store.cancelPremove()}
              onIdlePress={() => {
                if (!reviewing && !line) store.goTo(moves.length);
              }}
            />
            {result && resultSeenFor !== game.id && (
              <ResultDialog
                result={result}
                playerColor={playerColor}
                elo={setup.elo}
                onReview={canReview ? openReview : undefined}
                onRematch={() => store.rematch()}
                onNewGame={() => store.openSetup()}
                onClose={() => setResultSeenFor(game.id)}
              />
            )}
          </div>
        </div>
        {bars[1]}
      </main>

      <aside className="panel">{panelContent}</aside>

      <p className="visually-hidden" aria-live="polite">
        {live && !line && lastMove && `${lastMove.color === playerColor ? 'Toi' : opponent.name} : ${speakMove(lastMove)}`}
      </p>
    </div>
  );
}
