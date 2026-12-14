import type { Color } from 'chess.js';
import type { GameResult } from '../chess/outcome';
import type { PlayedMove } from '../game/types';
import type { BotStyle } from './personality';

type Lines = readonly string[];
type ByStyle = Record<BotStyle, Lines>;

/** Répliques du bot, par événement et par style. */
const SAY: Record<string, ByStyle> = {
  hello: {
    balanced: ['Bonne partie !', 'Que le meilleur gagne !'],
    attacking: ['Prépare-toi, ça va chauffer !', 'J’espère que ton roi est bien protégé…'],
    solid: ['Bonne chance pour percer ma défense.', 'On va prendre notre temps.'],
  },
  matesYou: {
    balanced: ['Échec et mat. Bien joué quand même !', 'Échec et mat !'],
    attacking: ['Échec et mat ! Je t’avais prévenu.', 'Et mat ! L’attaque a payé.'],
    solid: ['Échec et mat. La patience paie.', 'Mat. Pas à pas, on y arrive.'],
  },
  mated: {
    balanced: ['Bravo, très belle partie !', 'Bien joué, je n’ai rien vu venir.'],
    attacking: ['Aïe… Bien joué, je n’ai rien vu venir.', 'Mat ? J’aurais dû me méfier.'],
    solid: ['Mat… Ma défense n’a pas tenu.', 'Bien joué, tu as trouvé la faille.'],
  },
  resigned: {
    balanced: ['Merci pour la partie !'],
    attacking: ['Déjà ? On remet ça quand tu veux !'],
    solid: ['Merci pour la partie, à la prochaine.'],
  },
  draw: {
    balanced: ['Partie nulle, on s’est bien battus.'],
    attacking: ['Nulle ? J’aurais voulu plus d’action !'],
    solid: ['Une nulle, ça me va très bien.'],
  },
  winsOnTime: {
    balanced: ['Ta pendule est tombée !'],
    attacking: ['Le temps, c’est aussi une arme !'],
    solid: ['La pendule a parlé.'],
  },
  losesQueen: {
    balanced: ['Aïe, ma dame !', 'Non, pas ma dame !'],
    attacking: ['Aïe, ma dame ! C’était… presque voulu.', 'Ma dame ! Bon, j’attaque sans elle.'],
    solid: ['Aïe, ma dame… Je n’aurais pas dû la sortir.', 'Ma dame ! Quelle imprudence.'],
  },
  losesRook: {
    balanced: ['Ouille, ma tour.', 'Ma tour…'],
    attacking: ['Une tour ? Ce n’est qu’un détail.', 'Ma tour ! Peu importe, j’attaque.'],
    solid: ['Ma tour… Il va falloir se défendre.', 'Ouille, une tour de moins.'],
  },
  takesQueen: {
    balanced: ['Je prends la dame, merci !'],
    attacking: ['Merci pour la dame !', 'Miam, la dame !'],
    solid: ['Je ne vais pas refuser une dame.'],
  },
  takesRook: {
    balanced: ['Une tour de plus pour moi.'],
    attacking: ['Merci pour la tour !'],
    solid: ['Je garde cette tour bien au chaud.'],
  },
  promotes: {
    balanced: ['Une nouvelle dame !'],
    attacking: ['Et voilà une nouvelle dame !'],
    solid: ['Une dame de plus, en toute tranquillité.'],
  },
  youPromote: {
    balanced: ['Pas cette promotion…'],
    attacking: ['Une dame de plus en face ? Même pas peur.'],
    solid: ['Une promotion… Je l’avais vue venir, hélas.'],
  },
  checks: {
    balanced: ['Échec.'],
    attacking: ['Échec !', 'Ton roi n’est pas tranquille.', 'Échec, et ce n’est que le début.'],
    solid: ['Échec, au cas où.'],
  },
  checked: {
    balanced: ['Oh là, du calme.'],
    attacking: ['Même pas peur.'],
    solid: ['Je m’y attendais.'],
  },
  castles: {
    balanced: ['Roque, et on y va.'],
    attacking: ['Roi à l’abri, maintenant j’attaque.'],
    solid: ['Mon roi est à l’abri.', 'Roque. Tout est en ordre.'],
  },
};

/** Probabilité de commenter un événement mineur : l'attaquant est bavard, le défenseur discret. */
const CHATTINESS: Record<BotStyle, Record<'checks' | 'checked' | 'castles', number>> = {
  balanced: { checks: 0.25, checked: 0.2, castles: 0.3 },
  attacking: { checks: 0.6, checked: 0.3, castles: 0.25 },
  solid: { checks: 0.15, checked: 0.3, castles: 0.8 },
};

export interface ReactionContext {
  style: BotStyle;
  botColor: Color;
  /** Dernier coup joué, par le bot ou par le joueur ; nul au tout début. */
  move: PlayedMove | null;
  result: GameResult | null;
  random?: () => number;
}

/** Réplique du bot après un coup ou à la fin de la partie, ou null s'il reste silencieux. */
export function reactionTo({ style, botColor, move, result, random = Math.random }: ReactionContext): string | null {
  const voice: BotStyle = style in CHATTINESS ? style : 'balanced';
  const say = (event: keyof typeof SAY) => {
    const lines = SAY[event]![voice];
    return lines[Math.floor(random() * lines.length)]!;
  };
  const maybe = (event: 'checks' | 'checked' | 'castles') => (random() < CHATTINESS[voice][event] ? say(event) : null);

  if (result) {
    if (!result.winner) return say('draw');
    if (result.winner === botColor) {
      if (result.reason === 'checkmate') return say('matesYou');
      if (result.reason === 'resignation') return say('resigned');
      if (result.reason === 'timeout') return say('winsOnTime');
      return null;
    }
    return result.reason === 'checkmate' ? say('mated') : null;
  }
  if (!move) return say('hello');

  const byBot = move.color === botColor;
  if (byBot) {
    if (move.captured === 'q') return say('takesQueen');
    if (move.promotion === 'q') return say('promotes');
    if (move.captured === 'r') return say('takesRook');
    if (move.check) return maybe('checks');
    if (move.castling) return maybe('castles');
    return null;
  }
  if (move.captured === 'q') return say('losesQueen');
  if (move.promotion === 'q') return say('youPromote');
  if (move.captured === 'r') return say('losesRook');
  if (move.check) return maybe('checked');
  return null;
}
