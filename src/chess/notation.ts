import type { PieceSymbol } from 'chess.js';

const FRENCH_LETTERS: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };

const FRENCH_NAMES: Record<PieceSymbol, string> = {
  p: 'pion',
  n: 'cavalier',
  b: 'fou',
  r: 'tour',
  q: 'dame',
  k: 'roi',
};

export const pieceName = (type: PieceSymbol): string => FRENCH_NAMES[type];

/** `Nxf7+` devient `Cxf7+`. */
export const frenchSan = (san: string): string =>
  san.startsWith('O') ? san : san.replace(/[KQRBN]/g, (letter) => FRENCH_LETTERS[letter]!);

export type SanPart = { piece: PieceSymbol } | { text: string };

/** Découpe un coup pour afficher les pièces sous forme d'icônes. */
export function splitSan(san: string): SanPart[] {
  if (san.startsWith('O')) return [{ text: san }];
  return san
    .split(/([KQRBN])/)
    .filter(Boolean)
    .map((part) =>
      /^[KQRBN]$/.test(part) ? { piece: part.toLowerCase() as PieceSymbol } : { text: part },
    );
}

interface SpokenMove {
  san: string;
  piece: PieceSymbol;
  to: string;
  captured: PieceSymbol | null;
  promotion: PieceSymbol | null;
}

/** Description lue par les lecteurs d'écran. */
export function speakMove({ san, piece, to, captured, promotion }: SpokenMove): string {
  const action = san.startsWith('O-O-O')
    ? 'grand roque'
    : san.startsWith('O-O')
      ? 'petit roque'
      : `${pieceName(piece)} ${captured ? `prend ${pieceName(captured)} en` : 'en'} ${to}`;
  const promoted = promotion ? `, promotion en ${pieceName(promotion)}` : '';
  const threat = san.endsWith('#') ? ', échec et mat' : san.endsWith('+') ? ', échec' : '';
  return action + promoted + threat;
}
