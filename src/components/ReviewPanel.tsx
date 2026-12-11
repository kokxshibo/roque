import type { Color } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { START_FEN } from '../chess/board';
import { frenchSan, splitSan } from '../chess/notation';
import { findOpening } from '../chess/openings';
import { describeReason } from '../chess/outcome';
import { opponentFor } from '../engine/levels';
import { formatVerdict, type Verdict } from '../engine/score';
import { fenAt } from '../game/store';
import type { GameSnapshot } from '../game/types';
import { explainMove, GRADE_LABELS, variationSan } from '../review/explain';
import type { LineView } from '../review/line';
import type { ReviewState } from '../review/session';
import { GRADES, type GameReview, type Grade, type Variation } from '../review/types';
import { Avatar, PlayerAvatar } from './Avatar';
import { EvalGraph } from './EvalGraph';
import { GradeIcon } from './GradeIcon';
import { MoveList } from './MoveList';
import { Piece } from './Piece';
import { outcomeTitle } from './ResultDialog';
import './ReviewPanel.css';

/** Moments qui valent qu'on s'y arrête, dans un sens comme dans l'autre. */
const KEY_MOMENTS = new Set<Grade>(['brilliant', 'great', 'miss', 'mistake', 'blunder']);
/** Lignes du tableau ; « forcé » ne s'affiche que s'il y en a. */
const TABLE = GRADES.filter((grade) => grade !== 'forced');

export type ReviewView = 'summary' | 'moves';

interface ReviewPanelProps {
  game: GameSnapshot;
  state: ReviewState;
  view: ReviewView;
  line: LineView | null;
  onView: (view: ReviewView) => void;
  onGoTo: (ply: number) => void;
  onShowLine: (title: string, startPly: number, variation: Variation) => void;
  onLineStep: (step: number) => void;
  onCloseLine: () => void;
  onRetry: () => void;
  onLeave: () => void;
  onFlip: () => void;
}

export function ReviewPanel(props: ReviewPanelProps) {
  const { game, state, view, onRetry, onLeave } = props;
  const header = (
    <header className="review__header">
      <button type="button" className="icon-button" aria-label="Revenir à la partie" title="Revenir à la partie" onClick={onLeave}>
        <Undo2 size={20} />
      </button>
      <h1>{view === 'moves' && state.status === 'done' ? 'Coup par coup' : 'Bilan de la partie'}</h1>
    </header>
  );

  if (state.status === 'done') {
    return (
      <div className="review">
        {header}
        {view === 'summary' ? <Summary {...props} review={state.review} /> : <Moves {...props} review={state.review} />}
      </div>
    );
  }

  return (
    <div className="review">
      {header}
      {state.status === 'failed' ? (
        <div className="review__waiting">
          <p>L’analyse n’a pas pu aller au bout.</p>
          <button type="button" className="button button--primary" onClick={onRetry}>
            <RotateCcw size={18} /> Réessayer
          </button>
        </div>
      ) : (
        <Progress progress={state.status === 'running' ? state.progress : 0} total={game.moves.length} />
      )}
    </div>
  );
}

function Progress({ progress, total }: { progress: number; total: number }) {
  const percent = Math.round(progress * 100);
  return (
    <div className="review__waiting" role="status">
      <Sparkles className="review__spark" size={28} />
      <p>
        Stockfish examine tes {total} demi-coups, puis revoit en profondeur les moments décisifs.
      </p>
      <div className="review__bar" aria-hidden="true">
        <span style={{ transform: `scaleX(${progress})` }} />
      </div>
      <p className="review__percent">{percent} %</p>
    </div>
  );
}

const formatAccuracy = (value: number | null) => (value === null ? '–' : value.toFixed(1).replace('.', ','));

function Summary({ game, review, onView, onGoTo }: ReviewPanelProps & { review: GameReview }) {
  const opponent = opponentFor(game.setup.elo);
  const bot: Color = game.playerColor === 'w' ? 'b' : 'w';
  const count = (grade: Grade, color: Color) =>
    review.grades.filter((g, i) => g === grade && game.moves[i]!.color === color).length;
  const rows = game.moves.some((_, i) => review.grades[i] === 'forced') ? [...TABLE, 'forced' as const] : TABLE;
  const opening = findOpening(game.moves.map((move) => move.fen));

  const jump = (grade: Grade, color: Color) => {
    const index = review.grades.findIndex((g, i) => g === grade && game.moves[i]!.color === color);
    if (index === -1) return;
    onGoTo(index + 1);
    onView('moves');
  };

  return (
    <div className="review__body">
      {game.result && (
        <p className="review__result">
          {outcomeTitle(game.result, game.playerColor)} {describeReason(game.result)}
          {opening && <span> · {opening}</span>}
        </p>
      )}
      <EvalGraph
        positions={review.positions}
        moves={game.moves}
        grades={review.grades}
        current={game.viewPly}
        onSelect={(ply) => {
          onGoTo(ply);
          onView('moves');
        }}
      />
      <div className="review__accuracy">
        <div className="review__side">
          <PlayerAvatar size={34} />
          <span>Toi</span>
        </div>
        <div className="review__side review__side--bot">
          <span>{opponent.name}</span>
          <Avatar opponent={opponent} size={34} />
        </div>
        <strong>{formatAccuracy(review.accuracy[game.playerColor])}</strong>
        <p>Précision</p>
        <strong>{formatAccuracy(review.accuracy[bot])}</strong>
      </div>
      <table className="review__table">
        <caption className="visually-hidden">Nombre de coups par catégorie</caption>
        <thead className="visually-hidden">
          <tr>
            <th scope="col">Toi</th>
            <th scope="col">Catégorie</th>
            <th scope="col">{opponent.name}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((grade) => {
            const mine = count(grade, game.playerColor);
            const theirs = count(grade, bot);
            return (
              <tr key={grade} data-empty={mine + theirs === 0 ? '' : undefined}>
                <td>
                  <CountButton value={mine} label={`${GRADE_LABELS[grade].plural} : voir le premier`} onClick={() => jump(grade, game.playerColor)} />
                </td>
                <th scope="row">
                  <GradeIcon grade={grade} size={20} label={false} />
                  {GRADE_LABELS[grade].plural}
                </th>
                <td>
                  <CountButton value={theirs} label={`${GRADE_LABELS[grade].plural} de ${opponent.name} : voir le premier`} onClick={() => jump(grade, bot)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button
        type="button"
        className="button button--primary review__start"
        onClick={() => {
          onGoTo(Math.min(1, game.moves.length));
          onView('moves');
        }}
      >
        Revoir coup par coup
      </button>
    </div>
  );
}

function CountButton({ value, label, onClick }: { value: number; label: string; onClick: () => void }) {
  if (!value) return <span className="review__count">0</span>;
  return (
    <button type="button" className="review__count" aria-label={`${value} ${label}`} title="Voir le premier" onClick={onClick}>
      {value}
    </button>
  );
}

function Moves(props: ReviewPanelProps & { review: GameReview }) {
  const { game, review, line, onGoTo, onView, onShowLine, onFlip } = props;
  const { viewPly, moves } = game;
  const last = moves.length;
  const nextKey = review.grades.findIndex((grade, i) => i + 1 > viewPly && KEY_MOMENTS.has(grade));

  return (
    <div className="review__body review__body--moves">
      {line ? <LinePlayer {...props} line={line} /> : <Coach game={game} review={review} onShowLine={onShowLine} />}
      <EvalGraph
        positions={review.positions}
        moves={moves}
        grades={review.grades}
        current={line ? line.startPly : viewPly}
        height={52}
        onSelect={onGoTo}
      />
      <MoveList moves={moves} viewPly={viewPly} grades={review.grades} onGoTo={onGoTo} />
      <div className="game__navigation">
        <NavButton label="Revenir au début" disabled={viewPly === 0} onClick={() => onGoTo(0)}>
          <ChevronFirst />
        </NavButton>
        <NavButton label="Coup précédent" disabled={viewPly === 0} onClick={() => onGoTo(viewPly - 1)}>
          <ChevronLeft />
        </NavButton>
        <NavButton label="Coup suivant" disabled={viewPly === last} onClick={() => onGoTo(viewPly + 1)}>
          <ChevronRight />
        </NavButton>
        <NavButton label="Aller au dernier coup" disabled={viewPly === last} onClick={() => onGoTo(last)}>
          <ChevronLast />
        </NavButton>
        <NavButton label="Retourner l’échiquier" onClick={onFlip}>
          <RefreshCw />
        </NavButton>
      </div>
      <div className="review__actions">
        <button type="button" className="button" onClick={() => onView('summary')}>
          Bilan
        </button>
        <button type="button" className="button" disabled={nextKey === -1} onClick={() => onGoTo(nextKey + 1)}>
          <Crosshair size={17} /> Moment clé suivant
        </button>
      </div>
    </div>
  );
}

interface CoachProps {
  game: GameSnapshot;
  review: GameReview;
  onShowLine: ReviewPanelProps['onShowLine'];
}

function Coach({ game, review, onShowLine }: CoachProps) {
  const { viewPly, moves, playerColor, setup } = game;
  const opponent = opponentFor(setup.elo);
  const ply = viewPly - 1;
  const move = moves[ply];
  const fenBefore = fenAt(game, ply);
  const explanation = useMemo(() => {
    if (!move) return null;
    return explainMove({
      move,
      fenBefore,
      previousMove: moves[ply - 1],
      previousFen: ply > 0 ? fenAt(game, ply - 1) : undefined,
      review,
      ply,
      opening: findOpening(moves.slice(0, viewPly).map((m) => m.fen)),
      speakers: { player: playerColor, opponent: opponent.name },
    });
  }, [move, review, ply]);

  if (!move || !explanation) {
    return (
      <section className="coach">
        <p className="coach__lead">Position de départ.</p>
        <p className="coach__reason">Avance avec la flèche droite ou clique sur un coup pour lire son analyse.</p>
        <Choices title="Premiers coups conseillés" fen={START_FEN} position={review.positions[0]!} played={moves[0]?.uci} startPly={0} onShowLine={onShowLine} />
      </section>
    );
  }

  const mine = move.color === playerColor;
  const after = review.positions[viewPly]!;
  const before = review.positions[ply]!;
  const best = before.choices[0];
  const bad = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(explanation.grade);
  const reply = after.choices[0];

  return (
    <section className="coach" data-grade={explanation.grade} aria-live="polite">
      <div className="coach__head">
        <GradeIcon grade={explanation.grade} size={30} />
        <p className="coach__lead">
          <span className="coach__who">{mine ? 'Toi' : opponent.name}</span>
          <San san={move.san} /> {explanation.verdict}
        </p>
        <VerdictChip verdict={after.verdict} />
      </div>
      <p className="coach__reason">{explanation.reason}</p>
      <div className="coach__buttons">
        {explanation.allowedMate && (
          <button type="button" className="button coach__mate" onClick={() => onShowLine(`Mat en ${explanation.allowedMate!.moves}`, viewPly, explanation.allowedMate!.line)}>
            <Play size={16} /> Voir le mat
          </button>
        )}
        {explanation.missedMate && best && (
          <button type="button" className="button coach__best" onClick={() => onShowLine(`Mat en ${explanation.missedMate!.moves}`, ply, best)}>
            <Play size={16} /> Voir le mat manqué
          </button>
        )}
        {bad && !explanation.missedMate && best && (
          <button type="button" className="button coach__best" onClick={() => onShowLine('Meilleur coup', ply, best)}>
            <Play size={16} /> Meilleur coup
          </button>
        )}
        {bad && !explanation.allowedMate && reply && (
          <button type="button" className="button" onClick={() => onShowLine('La punition', viewPly, reply)}>
            <Play size={16} /> La punition
          </button>
        )}
      </div>
      <Choices title="Les meilleurs choix" fen={fenBefore} position={before} played={move.uci} startPly={ply} onShowLine={onShowLine} />
    </section>
  );
}

interface ChoicesProps {
  title: string;
  fen: string;
  position: GameReview['positions'][number];
  played: string | undefined;
  startPly: number;
  onShowLine: ReviewPanelProps['onShowLine'];
}

function Choices({ title, fen, position, played, startPly, onShowLine }: ChoicesProps) {
  if (!position.choices.length) return null;
  return (
    <div className="choices">
      <p className="choices__title">{title}</p>
      <ol>
        {position.choices.map((choice) => {
          const sans = variationSan(fen, choice.moves.slice(0, 6));
          const mate = choice.verdict.kind === 'mate';
          return (
            <li key={choice.moves[0]}>
              <button
                type="button"
                onClick={() => onShowLine(mate ? `Mat en ${Math.abs(choice.verdict.kind === 'mate' ? choice.verdict.value : 0)}` : 'Variante', startPly, choice)}
              >
                <VerdictChip verdict={choice.verdict} />
                <span className="choices__line">
                  <strong>
                    <San san={sans[0]!} />
                  </strong>{' '}
                  {sans.slice(1).map(frenchSan).join(' ')}
                  {choice.moves.length > 6 && ' …'}
                </span>
                {choice.moves[0] === played && <span className="choices__played">joué</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function LinePlayer({ line, onLineStep, onCloseLine }: ReviewPanelProps & { line: LineView }) {
  const [playing, setPlaying] = useState(true);
  const atEnd = line.step >= line.frames.length;

  // Lecture automatique : un coup toutes les 0,9 s, jusqu'au bout.
  useEffect(() => {
    if (!playing || atEnd) return;
    const timer = setTimeout(() => onLineStep(line.step + 1), line.step === 0 ? 450 : 900);
    return () => clearTimeout(timer);
  }, [playing, atEnd, line.step]);

  const go = (step: number) => {
    setPlaying(false);
    onLineStep(Math.min(Math.max(step, 0), line.frames.length));
  };

  return (
    <section className="coach coach--line" aria-live="polite">
      <div className="coach__head">
        <p className="coach__lead">{line.title}</p>
        <button type="button" className="icon-button" aria-label="Revenir à la partie" title="Revenir à la partie (Échap)" onClick={onCloseLine}>
          <X size={20} />
        </button>
      </div>
      <ol className="line__moves">
        {line.frames.map(({ san }, i) => (
          <li key={i}>
            <button type="button" aria-current={line.step === i + 1 ? 'step' : undefined} onClick={() => go(i + 1)}>
              {line.frames[i]!.color === 'w' && <span className="line__number">{moveNumber(line.startFen, i)}.</span>}
              {i === 0 && line.frames[0]!.color === 'b' && <span className="line__number">{moveNumber(line.startFen, 0)}…</span>}
              <San san={san} />
            </button>
          </li>
        ))}
      </ol>
      {line.mates && atEnd && <p className="coach__reason">Échec et mat.</p>}
      <div className="line__controls">
        <NavButton label="Coup précédent de la variante" disabled={line.step === 0} onClick={() => go(line.step - 1)}>
          <ChevronLeft />
        </NavButton>
        <NavButton
          label={playing && !atEnd ? 'Pause' : 'Lecture'}
          onClick={() => {
            if (atEnd) onLineStep(0);
            setPlaying(atEnd || !playing);
          }}
        >
          {playing && !atEnd ? <Pause /> : atEnd ? <RotateCcw /> : <Play />}
        </NavButton>
        <NavButton label="Coup suivant de la variante" disabled={atEnd} onClick={() => go(line.step + 1)}>
          <ChevronRight />
        </NavButton>
      </div>
    </section>
  );
}

/** Numéro du coup `index` de la variante, d'après la position de départ. */
function moveNumber(fen: string, index: number): number {
  const [, turn, , , , full] = fen.split(' ');
  const offset = turn === 'b' ? 1 : 0;
  return Number(full ?? 1) + Math.floor((index + offset) / 2);
}

function VerdictChip({ verdict }: { verdict: Verdict }) {
  const white = verdict.kind === 'mated' ? verdict.winner === 'w' : verdict.kind === 'drawn' ? true : verdict.value >= 0;
  return (
    <span className="verdict" data-side={white ? 'w' : 'b'}>
      {formatVerdict(verdict)}
    </span>
  );
}

/** Coup en notation anglaise, affiché avec des figurines. */
function San({ san }: { san: string }) {
  return (
    <span className="san" aria-label={frenchSan(san)}>
      {splitSan(san).map((part, i) =>
        'piece' in part ? (
          <span key={i} className="san__piece">
            <Piece type={part.piece} color="mono" />
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </span>
  );
}

function NavButton({ label, children, ...props }: { label: string; children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="icon-button" aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}
