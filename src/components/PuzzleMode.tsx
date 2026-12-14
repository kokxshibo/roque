import type { Color, Square } from 'chess.js';
import { Chess } from 'chess.js';
import { ArrowRight, Eye, Lightbulb, RefreshCw, RotateCcw, Share2 } from 'lucide-react';
import { share } from '../share';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { opposite, parsePieces, START_FEN } from '../chess/board';
import { frenchSan } from '../chess/notation';
import { profiles } from '../game/services';
import { sounds } from '../game/sounds';
import type { Preferences } from '../game/storage';
import type { PlayedMove } from '../game/types';
import { playSquares, playUci } from '../review/explore';
import { loadPuzzles, TIER_LABELS } from '../puzzles/catalog';
import { explainMiss, setUpPuzzle, TIERS, type Puzzle, type Tier } from '../puzzles/mate';
import { loadProgress, recordResult, resetTier, saveProgress, type PuzzleProgress } from '../puzzles/progress';
import { Board } from './Board';
import { freeMovable } from './movable';
import { Piece } from './Piece';
import { Segmented } from './Segmented';
import './PuzzleMode.css';

/** Durées en ms : le dernier coup adverse se joue sous les yeux, un coup faux reste visible un instant. */
const INTRO_DELAY = 650;
const WRONG_DELAY = 1300;

/** Prochain problème non résolu du palier, en reprenant après `after`. */
function nextUnsolved(list: readonly Puzzle[], progress: PuzzleProgress, after?: string): Puzzle | null {
  const start = after ? list.findIndex((puzzle) => puzzle.id === after) + 1 : 0;
  const ordered = [...list.slice(start), ...list.slice(0, start)];
  return ordered.find((puzzle) => !progress.results[puzzle.id] && puzzle.id !== after) ?? null;
}

interface PuzzleModeProps {
  preferences: Preferences;
  /** Problème ouvert par un lien partagé. */
  shared?: { id: string; key: number } | null;
}

export function PuzzleMode({ preferences, shared }: PuzzleModeProps) {
  const [catalog, setCatalog] = useState<Record<Tier, Puzzle[]> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [progress, setProgress] = useState(loadProgress);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    loadPuzzles().then(setCatalog, () => setLoadFailed(true));
  }, []);
  useEffect(() => saveProgress(progress), [progress]);
  // Les succès du mini-jeu suivent la progression.
  useEffect(() => {
    if (!catalog) return;
    profiles.recordPuzzles({
      streak: progress.streak,
      solved: Object.keys(progress.results).length,
      completedTiers: TIERS.filter((tier) => catalog[tier].every((candidate) => progress.results[candidate.id])),
    });
  }, [catalog, progress]);

  const list = catalog?.[progress.tier] ?? [];
  const puzzle = list.find((candidate) => candidate.id === currentId) ?? null;
  const finished = catalog !== null && list.every((candidate) => progress.results[candidate.id]);

  // À l'ouverture et au changement de palier : premier problème pas encore fait.
  useEffect(() => {
    if (!catalog) return;
    setCurrentId((id) => (list.some((candidate) => candidate.id === id) ? id : (nextUnsolved(list, progress)?.id ?? null)));
  }, [catalog, progress.tier]);

  // Un lien partagé ouvre directement son problème, même déjà fait.
  useEffect(() => {
    if (!catalog || !shared) return;
    const tier = TIERS.find((candidate) => catalog[candidate].some((puzzle) => puzzle.id === shared.id));
    if (!tier) return;
    setProgress((current) => ({ ...current, tier }));
    setCurrentId(shared.id);
  }, [catalog, shared?.key]);

  const chooseTier = (tier: Tier) => {
    setProgress((current) => ({ ...current, tier }));
    if (catalog) setCurrentId(nextUnsolved(catalog[tier], progress)?.id ?? null);
  };

  const record = (id: string, result: 'first-try' | 'helped') => setProgress((current) => recordResult(current, id, result));

  const goNext = () => setCurrentId(nextUnsolved(list, progress, currentId ?? undefined)?.id ?? null);

  const firstTry = list.filter((candidate) => progress.results[candidate.id] === 'first-try').length;
  const done = list.filter((candidate) => progress.results[candidate.id]).length;

  const header = (
    <div className="puzzles__header">
      <h1 className="puzzles__title">Mat en 1</h1>
      <Segmented
        legend="Difficulté"
        options={TIERS.map((tier) => ({ value: tier, label: TIER_LABELS[tier] }))}
        value={progress.tier}
        onChange={chooseTier}
      />
      <p className="puzzles__count">
        {done} sur {list.length || 100} faits · {firstTry} du premier coup
      </p>
    </div>
  );

  if (loadFailed || !catalog || !puzzle) {
    return (
      <>
        <main className="stage">
          <div className="player" />
          <div className="stage__board">
            <div className="stage__frame">
              <Board
                fen={START_FEN}
                orientation="w"
                lastMove={null}
                checkedKing={null}
                fallenKing={null}
                movable={null}
                premove={null}
                arrows={[]}
                showTargets={false}
                onMove={() => undefined}
                onCancelPremove={() => undefined}
                onIdlePress={() => undefined}
              />
            </div>
          </div>
          <div className="player" />
        </main>
        <aside className="panel">
          <div className="puzzles">
            {header}
            {loadFailed ? (
              <p className="puzzles__state">Les problèmes n’ont pas pu être chargés. Recharge la page pour réessayer.</p>
            ) : finished ? (
              <div className="puzzles__done">
                <p className="puzzles__state">
                  Palier {TIER_LABELS[progress.tier].toLowerCase()} terminé : {firstTry} problèmes sur {list.length} trouvés du
                  premier coup.
                </p>
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => {
                    const reset = resetTier(progress, list.map((candidate) => candidate.id));
                    setProgress(reset);
                    setCurrentId(nextUnsolved(list, reset)?.id ?? null);
                  }}
                >
                  <RotateCcw size={18} /> Recommencer ce palier
                </button>
                {progress.tier !== 'expert' && (
                  <button type="button" className="button" onClick={() => chooseTier(TIERS[TIERS.indexOf(progress.tier) + 1]!)}>
                    Palier suivant <ArrowRight size={18} />
                  </button>
                )}
              </div>
            ) : (
              <p className="puzzles__state">Chargement des problèmes…</p>
            )}
          </div>
        </aside>
      </>
    );
  }

  return (
    <PuzzleRound
      key={puzzle.id}
      puzzle={puzzle}
      number={list.indexOf(puzzle) + 1}
      header={header}
      progress={progress}
      flipped={flipped}
      preferences={preferences}
      onFlip={() => setFlipped(!flipped)}
      onRecord={(result) => record(puzzle.id, result)}
      onNext={goNext}
    />
  );
}

type RoundPhase = 'intro' | 'solving' | 'showing-miss' | 'retry' | 'solved' | 'revealed';

interface PuzzleRoundProps {
  puzzle: Puzzle;
  number: number;
  header: ReactNode;
  progress: PuzzleProgress;
  flipped: boolean;
  preferences: Preferences;
  onFlip: () => void;
  onRecord: (result: 'first-try' | 'helped') => void;
  onNext: () => void;
}

function PuzzleRound({ puzzle, number, header, progress, flipped, preferences, onFlip, onRecord, onNext }: PuzzleRoundProps) {
  const setup = useMemo(() => setUpPuzzle(puzzle), [puzzle]);
  const [phase, setPhase] = useState<RoundPhase>('intro');
  const [shown, setShown] = useState<{ fen: string; lastMove: PlayedMove | null }>({ fen: setup.before, lastMove: null });
  const [helped, setHelped] = useState(false);
  const [miss, setMiss] = useState<{ move: PlayedMove; reason: string } | null>(null);
  const [hint, setHint] = useState(false);
  const play = (move: PlayedMove) => preferences.sound && sounds.move(move);

  // Le dernier coup de l'adversaire se joue d'abord sous les yeux du joueur.
  useEffect(() => {
    const timer = setTimeout(() => {
      setShown({ fen: setup.fen, lastMove: setup.lastMove });
      setPhase('solving');
      play(setup.lastMove);
    }, INTRO_DELAY);
    return () => clearTimeout(timer);
  }, [setup]);

  // Un coup faux reste affiché un instant, puis la position revient.
  useEffect(() => {
    if (phase !== 'showing-miss') return;
    const timer = setTimeout(() => {
      setShown({ fen: setup.fen, lastMove: setup.lastMove });
      setPhase('retry');
    }, WRONG_DELAY);
    return () => clearTimeout(timer);
  }, [phase, setup]);

  const markHelped = () => {
    if (!helped) onRecord('helped');
    setHelped(true);
  };

  const attempt = (move: PlayedMove) => {
    setShown({ fen: move.fen, lastMove: move });
    setHint(false);
    play(move);
    if (move.uci === puzzle.solution) {
      setPhase('solved');
      if (!helped) onRecord('first-try');
      if (preferences.sound) sounds.end({ winner: setup.turn, reason: 'checkmate' }, true);
      return;
    }
    markHelped();
    setMiss({ move, reason: explainMiss(setup.fen, move.uci) });
    setPhase('showing-miss');
    if (preferences.sound) sounds.wrong();
  };

  const reveal = () => {
    markHelped();
    const solution = playUci(setup.fen, puzzle.solution)!;
    setShown({ fen: solution.fen, lastMove: solution });
    setHint(false);
    setPhase('revealed');
    play(solution);
  };

  const [sharedLabel, setSharedLabel] = useState<string | null>(null);
  const sharePuzzle = async () => {
    const outcome = await share({ kind: 'puzzle', id: puzzle.id }, 'Trouve le mat en 1 sur Roque');
    if (outcome !== 'failed') profiles.count('shares');
    setSharedLabel(outcome === 'copied' ? 'Lien copié !' : outcome === 'shared' ? 'Lien partagé !' : 'Partage impossible');
  };
  useEffect(() => {
    if (!sharedLabel) return;
    const timer = setTimeout(() => setSharedLabel(null), 2200);
    return () => clearTimeout(timer);
  }, [sharedLabel]);

  const solving = phase === 'solving' || phase === 'retry';
  const over = phase === 'solved' || phase === 'revealed';
  const defender = opposite(setup.turn);
  const orientation: Color = flipped ? defender : setup.turn;
  const chess = useMemo(() => new Chess(shown.fen), [shown.fen]);
  const checkedKing = chess.isCheck()
    ? (parsePieces(shown.fen).find((piece) => piece.type === 'k' && piece.color === chess.turn())?.square ?? null)
    : null;
  const side = setup.turn === 'w' ? 'Les blancs' : 'Les noirs';
  const solutionSan = useMemo(() => frenchSan(playUci(setup.fen, puzzle.solution)!.san), [setup, puzzle]);

  let message: string;
  if (phase === 'intro') message = 'Regarde le dernier coup de l’adversaire…';
  else if (phase === 'solved') message = helped ? 'Échec et mat ! Trouvé.' : 'Échec et mat ! Trouvé du premier coup.';
  else if (phase === 'revealed') message = `La solution : ${solutionSan}. Échec et mat.`;
  else if (miss) message = `Pas mat : ${miss.reason.charAt(0).toLowerCase()}${miss.reason.slice(1)}${phase === 'retry' ? ' Essaie encore.' : ''}`;
  else message = 'Trouve le seul coup qui fait échec et mat.';

  return (
    <>
      <main className="stage">
        <div className="player puzzle-bar">
          <span className="puzzle-bar__side" data-turn={setup.turn}>
            <Piece type="k" color={setup.turn} />
          </span>
          <p>
            <strong>{side} jouent</strong> et font mat en 1
          </p>
          <span className="puzzle-bar__id">n° {number}</span>
        </div>
        <div className="stage__board">
          <div className="stage__frame">
            <Board
              fen={shown.fen}
              orientation={orientation}
              lastMove={shown.lastMove}
              checkedKing={checkedKing}
              fallenKing={over ? defender : null}
              movable={solving ? freeMovable(setup.fen, setup.turn) : null}
              premove={null}
              arrows={[]}
              grade={phase === 'solved' ? 'best' : phase === 'showing-miss' ? 'miss' : null}
              hintSquare={hint && solving ? (puzzle.solution.slice(0, 2) as Square) : null}
              showTargets={preferences.legalMoves}
              onMove={(from, to, promotion) => {
                const move = playSquares(setup.fen, from, to, promotion);
                if (move && solving) attempt(move);
              }}
              onCancelPremove={() => undefined}
              onIdlePress={() => undefined}
            />
          </div>
        </div>
        <div className="player puzzle-bar puzzle-bar--bottom">
          <p>
            Série <strong>{progress.streak}</strong> · Record <strong>{progress.best}</strong>
          </p>
        </div>
      </main>
      <aside className="panel">
        <div className="puzzles">
          {header}
          <section className="coach puzzle-card" data-state={phase} aria-live="polite">
            <p className="coach__lead">
              {phase === 'solved' ? '✓ Bravo' : phase === 'revealed' ? 'Solution' : miss && !solving ? 'Raté' : `${side} jouent`}
            </p>
            <p className="coach__reason">{message}</p>
          </section>
          <div className="puzzles__actions">
            {over ? (
              <button type="button" className="button button--primary" autoFocus onClick={onNext}>
                Problème suivant <ArrowRight size={18} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="button"
                  disabled={!solving || hint}
                  onClick={() => {
                    markHelped();
                    setHint(true);
                  }}
                >
                  <Lightbulb size={18} /> Indice
                </button>
                <button type="button" className="button" disabled={!solving} onClick={reveal}>
                  <Eye size={18} /> Solution
                </button>
              </>
            )}
            <button type="button" className="icon-button" aria-label="Retourner l’échiquier" title="Retourner l’échiquier" onClick={onFlip}>
              <RefreshCw size={20} />
            </button>
          </div>
          <button type="button" className="button puzzles__share" onClick={() => void sharePuzzle()}>
            <Share2 size={17} /> {sharedLabel ?? 'Partager ce problème'}
          </button>
          <p className="puzzles__note">
            Position tirée d’une partie jouée par les bots de Roque : elle peut donc arriver sur l’échiquier, et un seul
            coup y fait mat. L’indice montre la pièce à jouer ; s’aider ou se tromper interrompt la série.
          </p>
        </div>
      </aside>
    </>
  );
}
