import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Handshake,
  Lightbulb,
  RefreshCw,
  Search,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { findOpening } from '../chess/openings';
import { describeReason } from '../chess/outcome';
import { opponentFor } from '../engine/levels';
import { toPgn } from '../game/pgn';
import { canOfferDraw, isLocal, isPlayerTurn, liveFen, takebackPlies, type GameStore } from '../game/store';
import { turnOf } from '../chess/board';
import type { GameSnapshot } from '../game/types';
import { MoveList } from './MoveList';
import { outcomeTitle } from './ResultDialog';
import './GamePanel.css';

interface GamePanelProps {
  game: GameSnapshot;
  store: GameStore;
  onFlip: () => void;
  /** Ouvre le bilan ; absent si la partie est trop courte. */
  onReview?: () => void;
  /** Ouvre la position affichée sur l'échiquier libre ; seulement une fois la partie finie. */
  onAnalyse?: () => void;
}

export function GamePanel({ game, store, onFlip, onReview, onAnalyse }: GamePanelProps) {
  const { moves, viewPly, phase, result } = game;
  const opening = findOpening(moves.map((move) => move.fen));
  const last = moves.length;

  return (
    <div className="game">
      <header className="game__header">
        <h1>
          {result
            ? outcomeTitle(result, isLocal(game) ? null : game.playerColor)
            : (opening ?? (last ? 'Partie en cours' : 'Nouvelle partie'))}
        </h1>
        {result && (
          <p>
            {describeReason(result)}
            {opening && ` · ${opening}`}
          </p>
        )}
      </header>

      {moves.length ? (
        <MoveList moves={moves} viewPly={viewPly} onGoTo={(ply) => store.goTo(ply)} />
      ) : (
        <p className="game__empty">
          {isLocal(game)
            ? 'Les blancs commencent. Chacun joue à son tour sur cet écran.'
            : game.playerColor === 'w'
              ? 'À toi de jouer le premier coup.'
              : 'Les blancs ouvrent la partie.'}
        </p>
      )}

      <Notice game={game} store={store} />

      <div className="game__navigation">
        <IconButton label="Revenir au début" disabled={viewPly === 0} onClick={() => store.goTo(0)}>
          <ChevronFirst />
        </IconButton>
        <IconButton label="Coup précédent" disabled={viewPly === 0} onClick={() => store.goTo(viewPly - 1)}>
          <ChevronLeft />
        </IconButton>
        <IconButton label="Coup suivant" disabled={viewPly === last} onClick={() => store.goTo(viewPly + 1)}>
          <ChevronRight />
        </IconButton>
        <IconButton label="Aller au dernier coup" disabled={viewPly === last} onClick={() => store.goTo(last)}>
          <ChevronLast />
        </IconButton>
        <IconButton label="Retourner l’échiquier" onClick={onFlip}>
          <RefreshCw />
        </IconButton>
        {onAnalyse && (
          <IconButton label="Analyser cette position" onClick={onAnalyse}>
            <Search />
          </IconButton>
        )}
      </div>

      {phase === 'over' ? (
        <OverActions game={game} store={store} onReview={onReview} />
      ) : (
        <PlayActions game={game} store={store} />
      )}
    </div>
  );
}

function PlayActions({ game, store }: { game: GameSnapshot; store: GameStore }) {
  const [confirming, setConfirming] = useState<'resign' | 'draw' | false>(false);
  const local = isLocal(game);
  const side = turnOf(liveFen(game)) === 'w' ? 'blancs' : 'noirs';

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  if (confirming) {
    return (
      <div className="game__actions game__actions--confirm">
        <button type="button" className="button" autoFocus onClick={() => setConfirming(false)}>
          Continuer
        </button>
        {confirming === 'draw' ? (
          <button type="button" className="button" onClick={() => void store.offerDraw()}>
            <Handshake size={18} /> Nulle acceptée
          </button>
        ) : (
          <button type="button" className="button button--danger" onClick={() => store.resign()}>
            <Flag size={18} /> {local ? `Abandon des ${side}` : 'Abandonner'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="game__actions">
      <Action
        icon={<Undo2 />}
        label="Annuler"
        title={local ? 'Annuler le dernier coup' : 'Annuler ton dernier coup'}
        disabled={!takebackPlies(game)}
        onClick={() => store.takeback()}
      />
      <Action
        icon={<Lightbulb />}
        label="Indice"
        busy={game.hintStatus === 'searching'}
        disabled={!isPlayerTurn(game)}
        onClick={() => void store.requestHint()}
      />
      <Action
        icon={<Handshake />}
        label="Nulle"
        title={
          local ? 'Nulle d’un commun accord' : canOfferDraw(game) ? 'Proposer la nulle' : 'La nulle se propose à ton tour, après le 15e coup'
        }
        busy={game.drawOffer === 'pending'}
        disabled={!canOfferDraw(game)}
        onClick={() => (local ? setConfirming('draw') : void store.offerDraw())}
      />
      <Action icon={<Flag />} label="Abandon" title={local ? `Les ${side} abandonnent` : undefined} onClick={() => setConfirming('resign')} />
    </div>
  );
}

function OverActions({ game, store, onReview }: { game: GameSnapshot; store: GameStore; onReview?: () => void }) {
  const [copied, setCopied] = useState(false);

  const copyPgn = async () => {
    try {
      await navigator.clipboard.writeText(toPgn(game));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="game__over" data-review={onReview ? '' : undefined}>
      {onReview && (
        <button type="button" className="button button--primary" onClick={onReview}>
          <Sparkles size={18} /> Bilan de la partie
        </button>
      )}
      <button type="button" className={`button${onReview ? '' : ' button--primary'}`} onClick={() => store.rematch()}>
        Revanche
      </button>
      <button type="button" className="button" onClick={() => store.openSetup()}>
        Nouvelle partie
      </button>
      <button type="button" className="button" onClick={() => void copyPgn()}>
        <Copy size={17} /> {copied ? 'PGN copié' : 'Copier le PGN'}
      </button>
    </div>
  );
}

function Notice({ game, store }: { game: GameSnapshot; store: GameStore }) {
  const { name } = opponentFor(game.setup.elo);
  let message: ReactNode = null;
  if (game.botStatus === 'failed') {
    message = (
      <>
        Le moteur d’échecs n’a pas répondu.
        <button type="button" onClick={() => store.retryBot()}>
          Relancer
        </button>
      </>
    );
  } else if (game.drawOffer === 'declined' && game.phase === 'playing' && !isLocal(game)) {
    message = `${name} refuse la nulle.`;
  }
  return (
    <div className="game__notice" role="status">
      {message && <p>{message}</p>}
    </div>
  );
}

interface ActionProps {
  icon: ReactNode;
  label: string;
  title?: string;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function Action({ icon, label, title, busy, disabled, onClick }: ActionProps) {
  return (
    <button
      type="button"
      className="action"
      title={title}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
}

function IconButton({ label, children, ...props }: { label: string; children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="icon-button" aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}
