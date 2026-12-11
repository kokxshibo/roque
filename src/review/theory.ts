/** Position sans les compteurs de coups : deux ordres de coups différents se rejoignent. */
const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Empreinte FNV-1a sur 32 bits. */
export function hashPosition(fen: string): number {
  let hash = 0x811c9dc5;
  for (const char of epd(fen)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

let positions: Promise<Set<number>> | undefined;
let loaded: Set<number> | null = null;

/** Positions connues de la théorie, chargées seulement au premier bilan. */
export function loadTheory(): Promise<Set<number>> {
  positions ??= import('./theory-data').then(({ default: data }) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    loaded = new Set(new Uint32Array(bytes.buffer));
    return loaded;
  });
  return positions;
}

/** Position connue de la théorie ? Faux tant que la base n'est pas chargée. */
export const isTheory = (fen: string): boolean => loaded?.has(hashPosition(fen)) ?? false;

/** Nombre de demi-coups, depuis le début, qui suivent la théorie. `fens` : positions après chaque coup. */
export async function countTheoryPlies(fens: readonly string[]): Promise<number> {
  const known = await loadTheory();
  const exit = fens.findIndex((fen) => !known.has(hashPosition(fen)));
  return exit === -1 ? fens.length : exit;
}
