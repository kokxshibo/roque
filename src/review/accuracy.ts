/*
 * Précision d'une partie selon la méthode publiée par Lichess : chaque coup est noté sur 100
 * d'après les chances de gain perdues, puis pondéré par l'instabilité de la position.
 * https://lichess.org/page/accuracy
 */

/** Note d'un coup, d'après les chances de gain (0 à 1) avant et après. */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * 100 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function deviation(values: number[]): number {
  const average = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
}

interface ScoredMove {
  accuracy: number;
  weight: number;
}

/**
 * `chances` : chances de gain des blancs dans chaque position, de la première à la dernière.
 * Les blancs jouent les coups d'indice pair.
 */
export function gameAccuracy(chances: readonly number[]): { w: number | null; b: number | null } {
  const moves = chances.length - 1;
  const size = Math.max(2, Math.min(8, Math.floor(moves / 10)));
  const percents = chances.map((chance) => 100 * chance);
  const scored: ScoredMove[] = [];
  for (let i = 0; i < moves; i++) {
    const start = Math.max(0, Math.min(i + 2 - size, chances.length - size));
    const weight = Math.max(0.5, Math.min(12, deviation(percents.slice(start, start + size))));
    const [before, after] = [chances[i]!, chances[i + 1]!];
    const accuracy = i % 2 === 0 ? moveAccuracy(before, after) : moveAccuracy(1 - before, 1 - after);
    scored.push({ accuracy, weight });
  }
  return {
    w: combine(scored.filter((_, i) => i % 2 === 0)),
    b: combine(scored.filter((_, i) => i % 2 === 1)),
  };
}

/** Moyenne entre la moyenne pondérée et la moyenne harmonique, qui punit davantage les gaffes. */
function combine(moves: ScoredMove[]): number | null {
  if (!moves.length) return null;
  const total = moves.reduce((sum, { weight }) => sum + weight, 0);
  const weighted = moves.reduce((sum, { accuracy, weight }) => sum + accuracy * weight, 0) / total;
  const harmonic = moves.length / moves.reduce((sum, { accuracy }) => sum + 1 / Math.max(accuracy, 1), 0);
  return (weighted + harmonic) / 2;
}
