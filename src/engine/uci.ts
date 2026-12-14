import type { Score } from './score';

export interface Line {
  /** Premier coup de la variante, au format UCI : `e2e4` ou `e7e8q`. */
  move: string;
  /** Suite prévue par le moteur, premier coup compris. */
  pv: string[];
  /** Évaluation du point de vue du camp au trait. */
  score: Score;
  depth: number;
}

export interface SearchRequest {
  /** Position de départ, si la partie ne commence pas de la position initiale. */
  fen?: string;
  /** Coups joués : transmis au moteur pour qu'il voie les répétitions. */
  moves?: readonly string[];
  options?: Readonly<Record<string, string | number | boolean>>;
  limit: { depth?: number; movetime?: number };
}

export interface SearchResult {
  bestMove: string | null;
  /** Variantes de la dernière profondeur entièrement explorée, la meilleure d'abord. */
  lines: Line[];
}

/** Le strict nécessaire d'un Worker, pour brancher un faux moteur ou un processus Node. */
export interface EngineTransport {
  postMessage(message: string): void;
  onmessage: ((event: { data: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  terminate(): void;
}

const INFO = /^info depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+) (lowerbound |upperbound )?.*? pv (.+)$/;

export function parseInfo(text: string): (Line & { rank: number }) | null {
  const match = INFO.exec(text);
  // Les bornes (lowerbound/upperbound) sont des valeurs provisoires : on les ignore.
  if (!match || match[5]) return null;
  const pv = match[6]!.trim().split(/\s+/);
  return {
    depth: Number(match[1]),
    rank: Number(match[2]),
    score: { kind: match[3] as 'cp' | 'mate', value: Number(match[4]) },
    move: pv[0]!,
    pv,
  };
}

/**
 * Rassemble les variantes profondeur par profondeur. Une recherche interrompue laisse une
 * dernière profondeur incomplète, dont les évaluations ne se comparent pas aux précédentes.
 */
export class LineCollector {
  private depth = 0;
  private current = new Map<number, Line>();
  private complete = new Map<number, Line>();

  add({ rank, ...line }: Line & { rank: number }): void {
    // En s'arrêtant, le moteur répète d'anciennes lignes renumérotées : on les écarte.
    if (line.depth < this.depth) return;
    if (line.depth > this.depth) {
      this.depth = line.depth;
      this.current = new Map();
    }
    this.current.set(rank, line);
    if (this.current.size >= this.complete.size) this.complete = this.current;
  }

  get lines(): Line[] {
    return [...this.complete.entries()].sort(([a], [b]) => a - b).map(([, line]) => line);
  }
}

const aborted = () => new DOMException('Recherche annulée', 'AbortError');

export const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

/**
 * Client UCI. Les recherches passent une par une : une nouvelle demande attend que
 * la précédente soit réellement terminée, sinon son `bestmove` serait mal attribué.
 */
export class UciEngine {
  private transport: EngineTransport | null = null;
  private ready: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private listener: ((line: string) => void) | null = null;
  private fail: ((error: Error) => void) | null = null;
  private currentOptions = new Map<string, string>();

  constructor(private readonly createTransport: () => EngineTransport) {}

  /** Démarre le moteur ; sans effet s'il tourne déjà. */
  warmUp(): Promise<void> {
    this.ready ??= this.start();
    return this.ready;
  }

  search(
    request: SearchRequest,
    signal?: AbortSignal,
    onLine?: (line: Line & { rank: number }) => void,
  ): Promise<SearchResult> {
    const run = this.queue.then(async () => {
      if (signal?.aborted) throw aborted();
      await this.warmUp();
      return this.run(request, signal, onLine);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  dispose(): void {
    this.transport?.terminate();
    this.reset();
  }

  private async start(): Promise<void> {
    const transport = this.createTransport();
    this.transport = transport;
    transport.onmessage = ({ data }) => this.listener?.(String(data));
    transport.onerror = () => {
      const fail = this.fail;
      transport.terminate();
      this.reset();
      fail?.(new Error("Le moteur d'échecs s'est arrêté."));
    };
    try {
      await this.exchange(['uci'], (line) => line === 'uciok');
      await this.exchange(['isready'], (line) => line === 'readyok');
    } catch (error) {
      this.reset();
      throw error;
    }
  }

  private reset(): void {
    this.transport = null;
    this.ready = null;
    this.listener = null;
    this.fail = null;
    this.currentOptions.clear();
  }

  private async run(
    { fen, moves = [], options = {}, limit }: SearchRequest,
    signal: AbortSignal | undefined,
    onLine: ((line: Line & { rank: number }) => void) | undefined,
  ): Promise<SearchResult> {
    if (signal?.aborted) throw aborted();
    const commands: string[] = [];
    for (const [name, value] of Object.entries(options)) {
      if (this.currentOptions.get(name) === String(value)) continue;
      this.currentOptions.set(name, String(value));
      commands.push(`setoption name ${name} value ${value}`);
    }
    const base = fen ? `position fen ${fen}` : 'position startpos';
    commands.push(moves.length ? `${base} moves ${moves.join(' ')}` : base);
    commands.push(
      ['go', limit.depth && `depth ${limit.depth}`, limit.movetime && `movetime ${Math.round(limit.movetime)}`]
        .filter(Boolean)
        .join(' '),
    );

    const collector = new LineCollector();
    let bestMove: string | null = null;
    const stop = () => this.transport?.postMessage('stop');
    signal?.addEventListener('abort', stop, { once: true });
    try {
      await this.exchange(commands, (text) => {
        if (text.startsWith('bestmove')) {
          const move = text.split(' ')[1];
          bestMove = move && move !== '(none)' ? move : null;
          return true;
        }
        const info = parseInfo(text);
        if (info) {
          collector.add(info);
          if (!signal?.aborted) onLine?.(info);
        }
        return false;
      });
    } finally {
      signal?.removeEventListener('abort', stop);
    }
    if (signal?.aborted) throw aborted();
    return { bestMove, lines: collector.lines };
  }

  private exchange(commands: string[], isDone: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = () => {
        this.listener = null;
        this.fail = null;
      };
      this.fail = (error) => {
        finish();
        reject(error);
      };
      this.listener = (line) => {
        if (!isDone(line)) return;
        finish();
        resolve();
      };
      for (const command of commands) this.transport?.postMessage(command);
    });
  }
}

export const createStockfish = (): UciEngine =>
  new UciEngine(
    () => new Worker(new URL('engine/stockfish.js', document.baseURI)) as unknown as EngineTransport,
  );
