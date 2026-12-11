import { Chess } from 'chess.js';

/** Nombre de positions examinées avant d'abandonner : borne le temps de calcul. */
const NODE_LIMIT = 1000;
/** Le calcul rend la main à l'interface après ce délai, en ms. */
const SLICE = 8;

/**
 * Cherche un mat forcé où chaque coup de l'attaquant donne échec, en `maxMoves` coups au plus.
 * Complète le moteur, qui écarte vite les sacrifices : ici toutes les défenses sont essayées,
 * donc un mat trouvé est certain. Renvoie la variante jusqu'au mat, avec la défense la plus longue.
 */
export async function findForcedMate(fen: string, maxMoves: number, signal?: AbortSignal): Promise<string[] | null> {
  const solver = new MateSolver(new Chess(fen), signal);
  for (let moves = 1; moves <= maxMoves; moves++) {
    const line = await solver.attack(moves);
    if (line || solver.exhausted) return line;
  }
  return null;
}

class MateSolver {
  private nodes = 0;
  private sliceEnd = performance.now() + SLICE;

  constructor(
    private readonly chess: Chess,
    private readonly signal: AbortSignal | undefined,
  ) {}

  get exhausted(): boolean {
    return this.nodes >= NODE_LIMIT;
  }

  /** Coup qui mate en `moves` coups au plus, suivi de la meilleure défense. */
  async attack(moves: number): Promise<string[] | null> {
    await this.breathe();
    this.nodes += 1;
    // La notation signale déjà les échecs (+) et les mats (#).
    const checks = this.chess.moves().filter((san) => /[+#]$/.test(san));
    const mate = checks.find((san) => san.endsWith('#'));
    if (mate) {
      const { lan } = this.chess.move(mate);
      this.chess.undo();
      return [lan];
    }
    if (moves === 1) return null;
    for (const check of checks) {
      if (this.exhausted) return null;
      const { lan } = this.chess.move(check);
      const defence = await this.defend(moves - 1);
      this.chess.undo();
      if (defence) return [lan, ...defence];
    }
    return null;
  }

  /** Défense qui tient le plus longtemps, ou null si l'une d'elles évite le mat. */
  private async defend(moves: number): Promise<string[] | null> {
    let longest: string[] | null = null;
    for (const reply of this.chess.moves()) {
      const { lan } = this.chess.move(reply);
      const line = this.chess.isDraw() ? null : await this.attack(moves);
      this.chess.undo();
      if (!line) return null;
      if (!longest || line.length + 1 > longest.length) longest = [lan, ...line];
    }
    return longest;
  }

  private async breathe(): Promise<void> {
    if (this.signal?.aborted) throw new DOMException('Analyse annulée', 'AbortError');
    if (performance.now() < this.sliceEnd) return;
    await new Promise((resolve) => setTimeout(resolve));
    this.sliceEnd = performance.now() + SLICE;
  }
}
