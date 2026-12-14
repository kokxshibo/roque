import type { PieceSymbol, Square } from 'chess.js';
import { Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { opposite, parsePieces, turnOf } from './chess/board';
import { speakMove } from './chess/notation';
import { premoveTargets } from './chess/premove';
import type { ArrowKind } from './components/Arrow';
import { Avatar, PlayerAvatar, SideAvatar } from './components/Avatar';
import { Board, type Movable, type Target } from './components/Board';
import { freeMovable } from './components/movable';
import { EvalBar } from './components/EvalBar';
import { GamePanel } from './components/GamePanel';
import { ProfilePanel } from './components/ProfilePanel';
import { Toasts } from './components/Toasts';
import { pieceImage, PieceSetContext, PieceSprite } from './components/Piece';
import { PlayerBar } from './components/PlayerBar';
import { PuzzleMode } from './components/PuzzleMode';
import { AnalysisMode } from './components/AnalysisMode';
import { readShared } from './share';
import { START_FEN } from './chess/board';
import { ResultDialog } from './components/ResultDialog';
import { ReviewPanel, type Origin, type ReviewView } from './components/ReviewPanel';
import { Settings } from './components/Settings';
import { SetupPanel } from './components/SetupPanel';
import { opponentFor } from './engine/levels';
import { reactionTo } from './engine/reactions';
import type { Verdict } from './engine/score';
import { loadHistory, type ArchivedGame } from './game/history';
import { useEvaluation, useGameSounds, usePreferences } from './game/hooks';
import { analysisEngine, analyst, reviews, store } from './game/services';
import { sounds } from './game/sounds';
import { sidesOf } from './game/sides';
import { fenAt, isLive, isLocal, isPlayerTurn } from './game/store';
import type { GameSnapshot, PlayedMove, SquarePair } from './game/types';
import {
  branchWith,
  explorationFen,
  pathKey,
  pathTo,
  playSquares,
  playUci,
  reviewBranch,
  type Exploration,
} from './review/explore';
import { lineFen, lineVerdict, openLine, type LineView } from './review/line';
import { loadTheory } from './review/theory';
import type { GameReview, Grade, Variation } from './review/types';
import { useLiveAnalysis } from './review/useLiveAnalysis';
import './styles/app.css';

/** Un bilan n'a de sens qu'avec au moins un coup de chaque camp. */
const MIN_REVIEW_PLIES = 2;
/** Notes pour lesquelles on montre le meilleur coup et la punition sur l'échiquier. */
const FLAWED = new Set<Grade>(['inaccuracy', 'mistake', 'miss', 'blunder']);

type PanelView = 'game' | 'review' | 'history';

/** Pièces que le joueur peut toucher, et où elles peuvent aller. */
function movableFor(game: GameSnapshot): Movable | null {
  if (game.phase !== 'playing' || !isLive(game)) return null;
  // À deux, c'est le camp au trait qui joue, blanc ou noir.
  const color = isLocal(game) ? turnOf(fenAt(game, game.moves.length)) : game.playerColor;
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

/** Meilleur coup (vert) et punition (rouge) d'un coup raté, joué en `ply`-ième position. */
function reviewArrows(review: GameReview, grade: Grade | undefined, ply: number): (SquarePair & { kind: ArrowKind })[] {
  if (!grade || !FLAWED.has(grade)) return [];
  return [
    ...toArrow(review.positions[ply - 1]?.choices[0]?.moves[0], 'best'),
    ...toArrow(review.positions[ply]?.choices[0]?.moves[0], 'threat'),
  ];
}

/** Dernière évaluation connue le long de la variante, en attendant l'analyse du dernier coup. */
function latestVerdict(
  review: GameReview,
  moves: readonly PlayedMove[],
  exploration: Exploration,
  analysed: ReadonlyMap<string, GameReview['positions'][number]>,
): Verdict {
  for (let count = exploration.step; count > 0; count--) {
    const position = analysed.get(pathKey(pathTo(moves, exploration, count)));
    if (position) return position.verdict;
  }
  return review.positions[exploration.startPly]!.verdict;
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
  const [exploration, setExploration] = useState<Exploration | null>(null);
  const [history, setHistory] = useState<ArchivedGame[]>([]);
  const lineRef = useRef(line);
  lineRef.current = line;
  const explorationRef = useRef(exploration);
  explorationRef.current = exploration;
  /** Partie contre le bot, ou mini-jeu des mats en 1. */
  const [mode, setMode] = useState<'play' | 'puzzles' | 'analysis'>('play');
  /** Position de départ de l'échiquier libre ; la clé force un nouveau départ. */
  const [analysisStart, setAnalysisStart] = useState({ fen: START_FEN, key: 0 });
  /** Problème ouvert par un lien partagé. */
  const [sharedPuzzle, setSharedPuzzle] = useState<{ id: string; key: number } | null>(null);
  const openAnalysis = (fen: string) => {
    setAnalysisStart({ fen, key: Date.now() });
    setMode('analysis');
  };

  // Liens partagés : #probleme=E12 ouvre ce problème, #position=… ouvre l'échiquier libre.
  useEffect(() => {
    const follow = () => {
      const target = readShared(location.hash);
      if (!target) return;
      if (target.kind === 'puzzle') {
        setSharedPuzzle({ id: target.id, key: Date.now() });
        setMode('puzzles');
      } else {
        openAnalysis(target.fen);
      }
      window.history.replaceState(null, '', location.pathname + location.search);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const { phase, playerColor, moves, viewPly, result, setup } = game;
  const panel: PanelView = chosenPanel === 'review' && reviewFor !== game.id ? 'game' : chosenPanel;
  const live = isLive(game);
  const review = reviewState.status === 'done' && reviewState.gameId === game.id ? reviewState.review : null;
  const reviewing = panel === 'review' && review !== null;
  const canReview = phase === 'over' && moves.length >= MIN_REVIEW_PLIES;

  // Les coups essayés pendant le bilan sont analysés au fur et à mesure.
  const tried = reviewing && exploration ? exploration : null;
  const analysed = useLiveAnalysis(
    analysisEngine,
    tried ? tried.moves.map((_, i) => pathTo(moves, tried, i + 1)) : [],
  );
  const branch = useMemo(
    () => (tried && review ? reviewBranch(moves, review, tried, analysed) : null),
    [tried, review, analysed, moves],
  );

  // En variante, l'échiquier montre la suite proposée à la place de la partie.
  const shownMoves = useMemo(() => {
    if (line) return [...line.base, ...line.frames.slice(0, line.step)];
    if (tried) return [...moves.slice(0, tried.startPly), ...tried.moves.slice(0, tried.step)];
    return moves.slice(0, viewPly);
  }, [moves, viewPly, line, tried]);
  const fen = line ? lineFen(line) : tried ? explorationFen(moves, tried) : fenAt(game, viewPly);
  const lastMove: PlayedMove | null = shownMoves.at(-1) ?? null;
  const local = isLocal(game);
  const sides = sidesOf(game);
  // À deux, l'échiquier peut se tourner vers le camp au trait.
  const facing = local && setup.autoFlip && phase === 'playing' ? turnOf(fen) : playerColor;
  const orientation = flipped ? opposite(facing) : facing;
  const opponent = opponentFor(setup.elo);
  // La pendule et les messages ne changent rien aux coups possibles.
  const movable = useMemo(() => movableFor(game), [phase, live, playerColor, moves]);
  const reviewMovable = useMemo(() => (reviewing && !line ? freeMovable(fen) : null), [reviewing, line, fen]);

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
      : tried
        ? latestVerdict(review, moves, tried, analysed)
        : review.positions[viewPly]!.verdict
    : (ended ?? evaluated);
  const showEval = preferences.evalBar || reviewing;
  useGameSounds(game, preferences.sound);

  useEffect(() => setFlipped(false), [phase === 'setup', playerColor]);
  // Les douze images d'un jeu de pièces se chargent d'avance : pas de case vide au premier coup.
  useEffect(() => {
    if (preferences.pieceSet === 'roque') return;
    for (const color of ['w', 'b'] as const) {
      for (const type of ['k', 'q', 'r', 'b', 'n', 'p'] as const) new Image().src = pieceImage(preferences.pieceSet, color, type);
    }
  }, [preferences.pieceSet]);

  // Le bot réagit à ce qui se passe sur l'échiquier, seulement en direct : pas à la reprise d'une partie.
  const [speech, setSpeech] = useState<{ text: string; key: number } | null>(null);
  const seen = useRef({ id: game.id, plies: moves.length, ended: result !== null });
  useEffect(() => {
    const before = seen.current;
    seen.current = { id: game.id, plies: moves.length, ended: result !== null };
    if (!preferences.reactions || local || mode !== 'play') return;
    let text: string | null = null;
    const context = { style: setup.style, botColor: opposite(playerColor) };
    if (before.id !== game.id) {
      if (phase === 'playing' && moves.length === 0) text = reactionTo({ ...context, move: null, result: null });
    } else if (result && !before.ended) {
      text = reactionTo({ ...context, move: moves.at(-1) ?? null, result });
    } else if (moves.length === before.plies + 1 && phase === 'playing') {
      text = reactionTo({ ...context, move: moves.at(-1)!, result: null });
    }
    if (text) setSpeech({ text, key: Date.now() });
  }, [game.id, moves.length, result]);
  useEffect(() => {
    if (!speech) return;
    const timer = setTimeout(() => setSpeech(null), 3800);
    return () => clearTimeout(timer);
  }, [speech]);
  useEffect(() => {
    setLine(null);
    setExploration(null);
  }, [game.id]);
  // Les coups essayés sont reconnus comme théoriques : la base doit être prête.
  useEffect(() => {
    if (reviewing) void loadTheory();
  }, [reviewing]);
  // Une analyse en cours n'a plus lieu d'être quand on passe à une autre partie.
  useEffect(() => {
    if (reviewState.status === 'running' && reviewState.gameId !== game.id) reviews.cancel();
  }, [game.id, reviewState]);

  const goTo = (ply: number) => {
    setLine(null);
    setExploration(null);
    store.goTo(ply);
  };

  /** Coups qui mènent à une origine : la partie, puis la variante jusqu'à cette position. */
  const originMoves = (origin: Origin): PlayedMove[] => {
    const played = store.getSnapshot().moves;
    const current = explorationRef.current;
    if ('ply' in origin || !current) return played.slice(0, 'ply' in origin ? origin.ply : 0);
    return [...played.slice(0, current.startPly), ...current.moves.slice(0, origin.step)];
  };

  /** Ajoute un coup à la variante en cours, ou en ouvre une depuis la position affichée. */
  const tryMove = (move: PlayedMove) => {
    setLine(null);
    setReviewView('moves');
    if (preferences.sound) sounds.move(move);
    const current = explorationRef.current;
    const { moves: played, viewPly: ply } = store.getSnapshot();
    if (!current) {
      // Le coup de la partie : on avance simplement dans la partie.
      if (played[ply]?.uci === move.uci) store.goTo(ply + 1);
      else setExploration({ startPly: ply, moves: [move], step: 1 });
      return;
    }
    if (current.step === 0 && played[current.startPly]?.uci === move.uci) {
      setExploration(null);
      store.goTo(current.startPly + 1);
      return;
    }
    setExploration(branchWith(current, move));
  };

  /** Joue un coup UCI depuis une origine (partie ou variante), comme si on l'avait posé sur l'échiquier. */
  const tryFrom = (origin: Origin, uci: string) => {
    const base = originMoves(origin);
    const move = playUci(base.at(-1)?.fen ?? fenAt(store.getSnapshot(), 0), uci);
    if (!move) return;
    if ('ply' in origin) {
      explorationRef.current = null;
      setExploration(null);
      store.goTo(origin.ply);
    } else if (explorationRef.current) {
      explorationRef.current = { ...explorationRef.current, step: origin.step };
    }
    tryMove(move);
  };

  const stepExploration = (step: number) => {
    const current = explorationRef.current;
    if (!current) return;
    const next = Math.min(Math.max(step, 0), current.moves.length);
    if (preferences.sound && next === current.step + 1) sounds.move(current.moves[next - 1]!);
    else if (preferences.sound && next !== current.step) sounds.step();
    setExploration({ ...current, step: next });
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

  const showLine = (title: string, origin: Origin, variation: Variation) => {
    const base = originMoves(origin);
    const startPly = 'ply' in origin ? origin.ply : (explorationRef.current?.startPly ?? 0);
    setLine(openLine(title, base, startPly, variation));
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest('input, [role="dialog"], [popover]')) return;
      if (modeRef.current !== 'play') return;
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
      const branchNow = explorationRef.current;
      if (branchNow) {
        const steps: Record<string, number> = {
          ArrowLeft: branchNow.step - 1,
          ArrowRight: branchNow.step + 1,
          ArrowUp: 0,
          ArrowDown: branchNow.moves.length,
        };
        if (event.key === 'Escape' || (event.key === 'ArrowLeft' && branchNow.step === 0)) setExploration(null);
        else if (event.key in steps) stepExploration(steps[event.key]!);
        else if (event.key === 'f') setFlipped((value) => !value);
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

  const triedPly = tried ? tried.startPly + tried.step : 0;
  const triedGrade = tried && branch && tried.step > 0 ? branch.grades[tried.step - 1] : undefined;
  const arrows = reviewing
    ? line
      ? []
      : tried
        ? branch
          ? reviewArrows(branch.review, triedGrade, triedPly)
          : []
        : reviewArrows(review, review.grades[viewPly - 1], viewPly)
    : live && game.hint
      ? [{ ...game.hint, kind: 'hint' as const }]
      : [];

  const barFor = (color: 'w' | 'b') => {
    const bot = !local && color !== playerColor;
    let avatar = <PlayerAvatar size={40} />;
    if (local) avatar = <SideAvatar color={color} size={40} />;
    else if (bot) avatar = <Avatar opponent={opponent} size={40} />;
    return (
      <PlayerBar
        key={color}
        name={sides.name(color)}
        detail={bot ? String(setup.elo) : undefined}
        avatar={avatar}
        color={color}
        moves={shownMoves}
        fen={fen}
        clock={game.clock}
        thinking={bot && game.botStatus === 'thinking'}
        speech={bot && mode === 'play' ? speech : null}
      />
    );
  };
  // Le camp du bas est celui vers lequel l'échiquier est tourné.
  const bars = [barFor(opposite(orientation)), barFor(orientation)];

  let panelContent;
  if (panel === 'history') {
    panelContent = <ProfilePanel games={history} onOpen={openArchived} onClose={() => setPanel('game')} />;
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
        exploration={tried}
        branch={branch}
        onView={(view) => {
          if (view === 'summary') setExploration(null);
          setLine(null);
          setReviewView(view);
        }}
        onGoTo={goTo}
        onTry={tryFrom}
        onShowLine={showLine}
        onLineStep={stepLine}
        onCloseLine={() => setLine(null)}
        onExploreStep={stepExploration}
        onCloseExploration={() => setExploration(null)}
        onRetry={() => void reviews.start(store.getSnapshot())}
        onLeave={() => {
          setLine(null);
          setExploration(null);
          setPanel('game');
        }}
        onFlip={() => setFlipped(!flipped)}
        onAnalyse={() => openAnalysis(fen)}
      />
    );
  } else {
    panelContent = (
      <GamePanel
        game={game}
        store={store}
        onFlip={() => setFlipped(!flipped)}
        onReview={canReview ? openReview : undefined}
        onAnalyse={phase === 'over' ? () => openAnalysis(fen) : undefined}
      />
    );
  }

  return (
    <PieceSetContext.Provider value={preferences.pieceSet}>
      <div
        className="app"
        data-phase={mode === 'play' ? phase : mode}
        data-eval={mode === 'analysis' || (mode === 'play' && showEval) ? '' : undefined}
      >
        <PieceSprite />
        <Toasts />

        <header className="masthead">
          <span className="wordmark">
            <svg viewBox="0 0 45 45" aria-hidden="true">
              <use href="#piece-br" />
            </svg>
            <span className="wordmark__name">Roque</span>
          </span>
          <nav className="modes" aria-label="Mode de jeu">
            <button type="button" aria-pressed={mode === 'play'} onClick={() => setMode('play')}>
              Partie
            </button>
            <button
              type="button"
              aria-pressed={mode === 'puzzles'}
              // Une pendule qui tourne ne s'arrête pas : on termine d'abord la partie.
              disabled={phase === 'playing' && setup.time !== null}
              title={phase === 'playing' && setup.time !== null ? 'Termine d’abord ta partie avec pendule' : undefined}
              onClick={() => setMode('puzzles')}
            >
              Mat en 1
            </button>
            <button
              type="button"
              aria-pressed={mode === 'analysis'}
              // Analyser pendant une partie, ce serait se faire souffler les coups.
              disabled={phase === 'playing'}
              title={phase === 'playing' ? 'Disponible une fois la partie terminée' : 'Échiquier libre et analyse'}
              onClick={() => setMode('analysis')}
            >
              Analyse
            </button>
          </nav>
          <div className="masthead__tools">
            {phase !== 'playing' && (
              <button
                type="button"
                className="icon-button"
                aria-label="Ton profil"
                title="Ton profil : Elo, succès, parties"
                aria-pressed={mode === 'play' && panel === 'history'}
                onClick={() => {
                  setHistory(loadHistory());
                  const open = mode !== 'play' || panel !== 'history';
                  setMode('play');
                  setPanel(open ? 'history' : 'game');
                }}
              >
                <Trophy size={21} />
              </button>
            )}
            <Settings preferences={preferences} onChange={updatePreferences} />
          </div>
        </header>

        {mode === 'puzzles' ? (
          <PuzzleMode preferences={preferences} shared={sharedPuzzle} />
        ) : mode === 'analysis' ? (
          <AnalysisMode key={analysisStart.key} preferences={preferences} initialFen={analysisStart.fen} />
        ) : (
          <>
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
                    fallenKing={live && !line && !tried && result?.winner ? opposite(result.winner) : null}
                    movable={line ? null : reviewing ? reviewMovable : movable}
                    premove={live ? game.premove : null}
                    arrows={arrows}
                    grade={
                      !reviewing || line ? null : tried ? (tried.step > 0 ? (triedGrade ?? null) : null) : viewPly > 0 ? review.grades[viewPly - 1] : null
                    }
                    showTargets={preferences.legalMoves}
                    onMove={(from, to, promotion) => {
                      if (reviewing) {
                        const move = playSquares(fen, from, to, promotion as PieceSymbol | undefined);
                        if (move) tryMove(move);
                      } else if (isPlayerTurn(game)) store.play(from, to, promotion);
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
                      local={local}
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
          </>
        )}

        <p className="visually-hidden" aria-live="polite">
          {mode === 'play' && live && !line && lastMove && `${sides.name(lastMove.color)} : ${speakMove(lastMove)}`}
        </p>
      </div>
    </PieceSetContext.Provider>
  );
}
