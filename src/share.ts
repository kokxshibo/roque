import { positionProblem } from './analysis/position';

export type ShareTarget = { kind: 'puzzle'; id: string } | { kind: 'position'; fen: string };

const PUZZLE_ID = /^[FMDE]\d{1,3}$/;

/** Lien direct vers un problème ou une position ; le fragment (#) fonctionne sur tout hébergement statique. */
export function shareUrl(target: ShareTarget, base = `${location.origin}${location.pathname}`): string {
  return target.kind === 'puzzle'
    ? `${base}#probleme=${target.id}`
    : `${base}#position=${encodeURIComponent(target.fen)}`;
}

/** Lit un lien partagé ; ignore tout ce qui n'est pas un problème existant ou une position valide. */
export function readShared(hash: string): ShareTarget | null {
  const match = /^#(probleme|position)=(.+)$/.exec(hash);
  if (!match) return null;
  if (match[1] === 'probleme') return PUZZLE_ID.test(match[2]!) ? { kind: 'puzzle', id: match[2]! } : null;
  try {
    const fen = decodeURIComponent(match[2]!).trim();
    return positionProblem(fen) === null ? { kind: 'position', fen } : null;
  } catch {
    return null;
  }
}

/**
 * Partage un lien : feuille de partage du téléphone si elle existe, sinon copie dans le presse-papiers.
 * Renvoie ce qui s'est passé, pour le dire au joueur.
 */
export async function share(target: ShareTarget, title: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = shareUrl(target);
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (touch && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'failed';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
