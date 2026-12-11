import { Chess } from 'chess.js';
import { resultTag } from '../chess/outcome';
import { opponentFor } from '../engine/levels';
import type { GameSnapshot } from './types';

export function toPgn({ moves, setup, playerColor, result }: GameSnapshot, date = new Date()): string {
  const chess = new Chess();
  for (const move of moves) chess.move(move.uci);
  const bot = `${opponentFor(setup.elo).name} (bot)`;
  const pad = (n: number) => String(n).padStart(2, '0');
  chess.setHeader('Event', 'Partie contre l’ordinateur');
  chess.setHeader('Site', 'Roque');
  chess.setHeader('Date', `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`);
  chess.setHeader('White', playerColor === 'w' ? 'Joueur' : bot);
  chess.setHeader('Black', playerColor === 'b' ? 'Joueur' : bot);
  chess.setHeader(playerColor === 'w' ? 'BlackElo' : 'WhiteElo', String(setup.elo));
  chess.setHeader('TimeControl', setup.time ? `${setup.time.initial / 1000}+${setup.time.increment / 1000}` : '-');
  chess.setHeader('Result', resultTag(result));
  return chess.pgn();
}
