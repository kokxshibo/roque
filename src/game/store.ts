import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { opposite, START_FEN, turnOf } from '../chess/board';
import { detectResult, resolveTimeout, type GameResult } from '../chess/outcome';
import type { Analyst } from '../engine/analyst';
import { thinkingTime, toCentipawns, type BotPlayer } from '../engine/bot';
import { DEFAULT_ELO } from '../engine/levels';
import { DRAW_TOLERANCE } from '../engine/personality';
import { isAbort } from '../engine/uci';
import { readTimes, remaining } from './clock';
import type { ClockTimes, GameSetup, GameSnapshot, PlayedMove } from './types';

const PREMOVE_DELAY = 160;
/** Le bot ne discute pas d'une nulle avant ce nombre de demi-coups. */
const MIN_DRAW_PLY = 30;
/** Après un refus, il faut attendre autant de demi-coups pour reproposer. */
const DRAW_COOLDOWN = 10;

export const DEFAULT_SETUP: GameSetup = {
  opponent: 'bot',
  elo: DEFAULT_ELO,
  style: 'balanced',
  color: 'w',
  time: null,
  autoFlip: false,
};

export interface SavedGame {
  id?: string;
  setup: GameSetup;
  playerColor: Color;
  moves: string[];
  times: (ClockTimes | null)[];
  clock: ClockTimes | null;
}

interface Dependencies {
  bot: BotPlayer;
  analyst: Analyst;
  random?: () => number;
  /** Durée minimale de réflexion du bot ; remplacée dans les tests. */
  thinkingTime?: typeof thinkingTime;
}

const initialSnapshot = (setup: GameSetup): GameSnapshot => ({
  id: '',
  phase: 'setup',
  setup,
  playerColor: setup.color === 'b' ? 'b' : 'w',
  moves: [],
  viewPly: 0,
  result: null,
  clock: null,
  premove: null,
  hint: null,
  botStatus: 'idle',
  hintStatus: 'idle',
  drawOffer: 'available',
});

/** Les sauvegardes d'avant la partie à deux et les styles n'ont pas ces champs : on les complète. */
export const completeSetup = (setup: Partial<GameSetup>): GameSetup => ({ ...DEFAULT_SETUP, ...setup });

const createId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Une partie terminée, telle qu'on l'archive. */
export interface FinishedGame {
  id: string;
  setup: GameSetup;
  playerColor: Color;
  moves: readonly string[];
  result: GameResult;
}

/** Rejoue des coups UCI ; null si l'un d'eux est illégal. */
export function replay(moves: readonly string[]): { chess: Chess; played: PlayedMove[] } | null {
  const chess = new Chess();
  const played: PlayedMove[] = [];
  try {
    for (const uci of moves) played.push(toPlayedMove(chess.move(uci), chess.isCheck()));
  } catch {
    return null;
  }
  return { chess, played };
}

export const toPlayedMove = (move: Move, check: boolean): PlayedMove => ({
  san: move.san,
  uci: move.lan,
  from: move.from,
  to: move.to,
  color: move.color,
  piece: move.piece,
  captured: move.captured ?? null,
  promotion: move.promotion ?? null,
  castling: move.isKingsideCastle() || move.isQueensideCastle(),
  enPassant: move.isEnPassant(),
  check,
  fen: move.after,
});

/** Position affichée après `ply` demi-coups. */
export const fenAt = (snapshot: Pick<GameSnapshot, 'moves'>, ply: number): string =>
  snapshot.moves[ply - 1]?.fen ?? START_FEN;

export const liveFen = (snapshot: Pick<GameSnapshot, 'moves'>): string =>
  fenAt(snapshot, snapshot.moves.length);

export const isLive = (snapshot: GameSnapshot): boolean => snapshot.viewPly === snapshot.moves.length;

export const isLocal = (snapshot: Pick<GameSnapshot, 'setup'>): boolean => snapshot.setup.opponent === 'human';

/** À deux sur le même écran, c'est toujours au tour d'un joueur. */
export const isPlayerTurn = (snapshot: GameSnapshot): boolean =>
  snapshot.phase === 'playing' && (isLocal(snapshot) || turnOf(liveFen(snapshot)) === snapshot.playerColor);

/** Nombre de demi-coups à retirer pour que le joueur retrouve la main sur son dernier coup. */
export function takebackPlies(snapshot: GameSnapshot): number {
  if (snapshot.phase !== 'playing') return 0;
  // À deux, on annule seulement le dernier coup, quel que soit le camp.
  const plies = isLocal(snapshot) ? 1 : isPlayerTurn(snapshot) ? 2 : 1;
  return snapshot.moves.length >= plies ? plies : 0;
}

export const canOfferDraw = (snapshot: GameSnapshot): boolean =>
  isLocal(snapshot)
    ? snapshot.phase === 'playing' && snapshot.moves.length >= 2
    : isPlayerTurn(snapshot) && snapshot.drawOffer === 'available' && snapshot.moves.length >= MIN_DRAW_PLY;

/**
 * Déroulement d'une partie, indépendant de l'affichage. Les règles viennent de chess.js ;
 * ce store orchestre les tours, la pendule, le bot et les actions du joueur.
 */
export class GameStore {
  private snapshot: GameSnapshot;
  private readonly listeners = new Set<() => void>();
  private chess = new Chess();
  /** Temps des pendules avant chaque coup, pour les rendre lors d'une reprise. */
  private times: (ClockTimes | null)[] = [];
  private flagTimer: ReturnType<typeof setTimeout> | undefined;
  private premoveTimer: ReturnType<typeof setTimeout> | undefined;
  /** Annule tout travail lié à la position courante : réflexion, indice, offre de nulle. */
  private turn = new AbortController();
  private drawDeclinedAt = -Infinity;

  constructor(
    private readonly deps: Dependencies,
    setup: GameSetup = DEFAULT_SETUP,
  ) {
    this.snapshot = initialSnapshot(setup);
  }

  getSnapshot = (): GameSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // --- Cycle de vie -------------------------------------------------------

  configure(setup: Partial<GameSetup>): void {
    if (this.snapshot.phase !== 'setup') return;
    const next = { ...this.snapshot.setup, ...setup };
    this.patch({ setup: next, playerColor: next.color === 'b' ? 'b' : 'w' });
  }

  openSetup(): void {
    this.clear();
    this.patch(initialSnapshot(this.snapshot.setup));
  }

  start(): void {
    const { setup } = this.snapshot;
    const random = this.deps.random ?? Math.random;
    const playerColor = setup.opponent === 'human' ? 'w' : setup.color === 'random' ? (random() < 0.5 ? 'w' : 'b') : setup.color;
    this.begin(setup, playerColor);
  }

  /** Même adversaire, même cadence, couleurs inversées (à deux, les joueurs changent simplement de place). */
  rematch(): void {
    this.begin(this.snapshot.setup, isLocal(this.snapshot) ? 'w' : opposite(this.snapshot.playerColor));
  }

  save(): SavedGame | null {
    const { id, phase, setup, playerColor, moves, clock } = this.snapshot;
    if (phase !== 'playing') return null;
    return {
      id,
      setup,
      playerColor,
      moves: moves.map((move) => move.uci),
      times: this.times,
      clock: clock && readTimes(clock, Date.now()),
    };
  }

  /** Reprend une partie sauvegardée. La pendule ne tourne pas pendant l'absence. */
  restore(saved: SavedGame): boolean {
    const replayed = replay(saved.moves);
    if (!replayed || detectResult(replayed.chess)) return false;
    const { chess, played: moves } = replayed;
    this.clear();
    this.chess = chess;
    this.times = [...saved.times];
    this.patch({
      ...initialSnapshot(completeSetup(saved.setup)),
      id: saved.id ?? createId(),
      phase: 'playing',
      playerColor: saved.playerColor,
      moves,
      viewPly: moves.length,
      clock: saved.clock && { ...saved.clock, running: null, since: 0 },
    });
    this.beginTurn();
    return true;
  }

  /** Ouvre une partie archivée, pour la revoir. */
  load(game: FinishedGame): boolean {
    const replayed = replay(game.moves);
    if (!replayed) return false;
    this.clear();
    this.chess = replayed.chess;
    this.times = [];
    this.patch({
      ...initialSnapshot(completeSetup(game.setup)),
      id: game.id,
      phase: 'over',
      playerColor: game.playerColor,
      moves: replayed.played,
      viewPly: replayed.played.length,
      result: game.result,
    });
    return true;
  }

  /** La partie qui vient de se terminer, ou null. */
  finished(): FinishedGame | null {
    const { id, phase, setup, playerColor, moves, result } = this.snapshot;
    if (phase !== 'over' || !result) return null;
    return { id, setup, playerColor, moves: moves.map((move) => move.uci), result };
  }

  // --- Actions du joueur --------------------------------------------------

  legalMoves(): Move[] {
    return this.chess.moves({ verbose: true });
  }

  play(from: Square, to: Square, promotion?: PieceSymbol): boolean {
    if (!isPlayerTurn(this.snapshot)) return false;
    return this.apply({ from, to, promotion });
  }

  setPremove(from: Square, to: Square): void {
    if (this.snapshot.phase !== 'playing' || isPlayerTurn(this.snapshot)) return;
    this.patch({ premove: { from, to } });
  }

  cancelPremove(): void {
    clearTimeout(this.premoveTimer);
    if (this.snapshot.premove) this.patch({ premove: null });
  }

  takeback(): void {
    const plies = takebackPlies(this.snapshot);
    if (!plies) return;
    this.clear();
    for (let i = 0; i < plies; i++) this.chess.undo();
    const moves = this.snapshot.moves.slice(0, -plies);
    const times = this.times[moves.length];
    this.times = this.times.slice(0, moves.length);
    this.patch({
      moves,
      viewPly: moves.length,
      premove: null,
      hint: null,
      hintStatus: 'idle',
      botStatus: 'idle',
      drawOffer: 'available',
      clock: times ? { ...times, running: null, since: 0 } : null,
    });
    this.drawDeclinedAt = -Infinity;
    this.beginTurn();
  }

  /** Abandon du joueur ; à deux, c'est le camp au trait qui abandonne. */
  resign(): void {
    if (this.snapshot.phase !== 'playing') return;
    const loser = isLocal(this.snapshot) ? this.chess.turn() : this.snapshot.playerColor;
    this.finish({ winner: opposite(loser), reason: 'resignation' });
  }

  async offerDraw(): Promise<void> {
    if (!canOfferDraw(this.snapshot)) return;
    // À deux, les joueurs se sont mis d'accord devant l'échiquier.
    if (isLocal(this.snapshot)) return this.finish({ winner: null, reason: 'agreement' });
    const { signal } = this.turn;
    this.patch({ drawOffer: 'pending' });
    const score = await this.deps.analyst.assess(liveFen(this.snapshot), signal).catch(() => null);
    if (signal.aborted) return;
    const forWhite = score ? toCentipawns(score) : Infinity;
    const forBot = this.snapshot.playerColor === 'w' ? -forWhite : forWhite;
    if (score && forBot <= DRAW_TOLERANCE[this.snapshot.setup.style]) {
      this.finish({ winner: null, reason: 'agreement' });
    } else {
      this.drawDeclinedAt = this.snapshot.moves.length;
      this.patch({ drawOffer: 'declined' });
    }
  }

  async requestHint(): Promise<void> {
    if (!isPlayerTurn(this.snapshot) || this.snapshot.hintStatus === 'searching') return;
    const { signal } = this.turn;
    this.patch({ hintStatus: 'searching', hint: null, viewPly: this.snapshot.moves.length });
    const move = await this.deps.analyst.suggest(liveFen(this.snapshot), signal).catch(() => null);
    if (signal.aborted) return;
    this.patch({
      hintStatus: 'idle',
      hint: move ? { from: move.slice(0, 2) as Square, to: move.slice(2, 4) as Square } : null,
    });
  }

  retryBot(): void {
    if (this.snapshot.botStatus === 'failed') void this.playBot();
  }

  // --- Relecture ----------------------------------------------------------

  goTo(ply: number): void {
    const viewPly = Math.min(Math.max(ply, 0), this.snapshot.moves.length);
    if (viewPly !== this.snapshot.viewPly) this.patch({ viewPly });
  }

  // --- Mécanique interne --------------------------------------------------

  private begin(setup: GameSetup, playerColor: Color): void {
    this.clear();
    this.chess = new Chess();
    this.times = [];
    this.drawDeclinedAt = -Infinity;
    const { time } = setup;
    this.patch({
      ...initialSnapshot(setup),
      id: createId(),
      phase: 'playing',
      playerColor,
      clock: time && { w: time.initial, b: time.initial, running: null, since: 0 },
    });
    this.beginTurn();
  }

  private apply(input: { from: Square; to: Square; promotion?: PieceSymbol } | string): boolean {
    const now = Date.now();
    const { clock, setup, moves, viewPly, premove, playerColor } = this.snapshot;
    const before = clock && readTimes(clock, now);
    let move: Move;
    try {
      move = this.chess.move(input);
    } catch {
      return false;
    }
    this.clear();
    this.times = [...this.times.slice(0, moves.length), before];

    let after = before;
    // Comme sur l'échiquier d'un club, le premier coup de chacun est hors temps.
    if (before && setup.time && moves.length >= 2) {
      after = { ...before, [move.color]: before[move.color] + setup.time.increment };
    }
    const nextMoves = [...moves, toPlayedMove(move, this.chess.isCheck())];
    const played = nextMoves.length;
    this.patch({
      moves: nextMoves,
      // Un joueur qui relit la partie n'est pas arraché à sa relecture par la réponse du bot.
      viewPly: viewPly === moves.length ? played : viewPly,
      // Le premove attend la réponse du bot ; un coup joué à la main le remplace.
      premove: move.color === playerColor ? null : premove,
      hint: null,
      hintStatus: 'idle',
      botStatus: 'idle',
      drawOffer: played - this.drawDeclinedAt >= DRAW_COOLDOWN ? 'available' : 'declined',
      clock: after && { ...after, running: null, since: now },
    });

    const result = detectResult(this.chess);
    if (result) this.finish(result);
    else this.beginTurn();
    return true;
  }

  private beginTurn(): void {
    this.startClock();
    if (!isPlayerTurn(this.snapshot)) void this.playBot();
    else if (this.snapshot.premove) this.schedulePremove();
  }

  private startClock(): void {
    const { clock, moves } = this.snapshot;
    if (!clock || moves.length < 2) return;
    const running = this.chess.turn();
    const since = Date.now();
    this.patch({ clock: { ...clock, running, since } });
    this.flagTimer = setTimeout(() => this.checkFlag(), remaining(clock, running, since));
  }

  private checkFlag(): void {
    const { clock, phase } = this.snapshot;
    if (phase !== 'playing' || !clock?.running) return;
    const left = remaining(clock, clock.running, Date.now());
    // Le minuteur peut se déclencher un peu trop tôt : on ne tranche que sur le temps réel.
    if (left > 0) this.flagTimer = setTimeout(() => this.checkFlag(), left);
    else this.finish(resolveTimeout(this.chess.fen(), clock.running));
  }

  private schedulePremove(): void {
    this.premoveTimer = setTimeout(() => {
      const { premove } = this.snapshot;
      if (!premove) return;
      this.patch({ premove: null });
      this.play(premove.from, premove.to, 'q');
    }, PREMOVE_DELAY);
  }

  private async playBot(): Promise<void> {
    const { signal } = this.turn;
    const { setup, moves, clock, playerColor } = this.snapshot;
    this.patch({ botStatus: 'thinking' });
    const started = Date.now();
    const botClock = clock && {
      remaining: remaining(clock, opposite(playerColor), started),
      increment: setup.time?.increment ?? 0,
    };
    try {
      const move = await this.deps.bot.chooseMove(
        {
          elo: setup.elo,
          style: setup.style,
          fen: liveFen(this.snapshot),
          moves: moves.map((m) => m.uci),
          clock: botClock,
        },
        signal,
      );
      const pause = (this.deps.thinkingTime ?? thinkingTime)(botClock, moves.length);
      await wait(pause - (Date.now() - started), signal);
      if (!signal.aborted && !this.apply(move)) throw new Error(`Coup illégal proposé par le moteur : ${move}`);
    } catch (error) {
      if (signal.aborted || isAbort(error)) return;
      console.error(error);
      this.patch({ botStatus: 'failed' });
    }
  }

  private finish(result: GameResult): void {
    const { clock } = this.snapshot;
    const stopped = clock && { ...readTimes(clock, Date.now()), running: null, since: 0 };
    this.clear();
    this.patch({
      phase: 'over',
      result,
      clock: stopped,
      viewPly: this.snapshot.moves.length,
      premove: null,
      hint: null,
      hintStatus: 'idle',
      botStatus: 'idle',
      drawOffer: 'available',
    });
  }

  /** Arrête les minuteurs et annule les recherches en cours. */
  private clear(): void {
    clearTimeout(this.flagTimer);
    clearTimeout(this.premoveTimer);
    this.turn.abort();
    this.turn = new AbortController();
  }

  private patch(changes: Partial<GameSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...changes };
    for (const listener of this.listeners) listener();
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (ms <= 0 || signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });
}
