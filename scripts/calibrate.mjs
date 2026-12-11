/**
 * Mesure la force relative des niveaux en les faisant jouer les uns contre les autres.
 *
 *   node scripts/calibrate.mjs                          niveaux de l'app (250 à 1300)
 *   node scripts/calibrate.mjs --games 60 d1n420 d2n150 réglages au choix (profondeur, bruit)
 *
 * Les Elo obtenus sont ancrés sur les niveaux bridés de Stockfish (1320 et plus).
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const gamesIndex = args.indexOf('--games');
const GAMES = gamesIndex === -1 ? 40 : Number(args.splice(gamesIndex, 2)[1]);
const ANCHORS = [1320, 1500, 1700];
const NEIGHBOURS = 3;
const MAX_PLIES = 240;

const vite = await createServer({ root, server: { middlewareMode: true, ws: false, watch: null }, logLevel: 'error' });
const { UciEngine } = await vite.ssrLoadModule('/src/engine/uci.ts');
const { pickFallibleMove } = await vite.ssrLoadModule('/src/engine/bot.ts');
const { strengthFor } = await vite.ssrLoadModule('/src/engine/levels.ts');
const { materialBalance } = await vite.ssrLoadModule('/src/chess/board.ts');

// Copié en .cjs : le paquet est en modules ES, pas le script du moteur.
const directory = mkdtempSync(join(tmpdir(), 'roque-'));
copyFileSync(join(root, 'public/engine/stockfish.js'), join(directory, 'stockfish.cjs'));
copyFileSync(join(root, 'public/engine/stockfish.wasm'), join(directory, 'stockfish.wasm'));

function createEngine() {
  return new UciEngine(() => {
    const child = spawn(process.execPath, [join(directory, 'stockfish.cjs')]);
    const transport = {
      postMessage: (message) => child.stdin.write(`${message}\n`),
      onmessage: null,
      onerror: null,
      terminate: () => child.kill(),
    };
    createInterface({ input: child.stdout }).on('line', (data) => transport.onmessage?.({ data }));
    child.on('error', (error) => transport.onerror?.(error));
    return transport;
  });
}

const players = [
  ...(args.length
    ? args.map((name) => {
        const [, depth, noise] = /^d(\d+)n(\d+)$/.exec(name);
        return { name, depth: Number(depth), noise: Number(noise) };
      })
    : [250, 400, 500, 650, 800, 950, 1100, 1250].map((elo) => ({ name: String(elo), ...strengthFor(elo) }))),
  ...ANCHORS.map((elo) => ({ name: `sf${elo}`, anchor: elo })),
];

async function chooseMove(engine, player, moves) {
  if (player.anchor) {
    const options = { UCI_LimitStrength: true, UCI_Elo: player.anchor, MultiPV: 1 };
    return (await engine.search({ moves, options, limit: { depth: 8 } })).bestMove;
  }
  const options = { UCI_LimitStrength: false, MultiPV: 256 };
  const { lines, bestMove } = await engine.search({ moves, options, limit: { depth: player.depth } });
  return pickFallibleMove(lines, player.noise) ?? bestMove;
}

/** Score des blancs : 1, 0,5 ou 0. */
async function playGame(engine, white, black) {
  const chess = new Chess();
  const moves = [];
  while (!chess.isGameOver() && moves.length < MAX_PLIES) {
    const move = await chooseMove(engine, chess.turn() === 'w' ? white : black, moves);
    moves.push(chess.move(move).lan);
  }
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 0 : 1;
  const balance = chess.isGameOver() ? 0 : materialBalance(chess.fen());
  return Math.abs(balance) < 5 ? 0.5 : balance > 0 ? 1 : 0;
}

const pairings = [];
for (let game = 0; game < GAMES; game++)
  for (let i = 0; i < players.length; i++)
    for (let j = i + 1; j <= Math.min(i + NEIGHBOURS, players.length - 1); j++)
      pairings.push(game % 2 ? [i, j] : [j, i]);

const points = players.map(() => players.map(() => 0));
const total = pairings.length;
await Promise.all(
  Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
    const engine = createEngine();
    for (let pairing = pairings.pop(); pairing; pairing = pairings.pop()) {
      const [white, black] = pairing;
      const score = await playGame(engine, players[white], players[black]);
      points[white][black] += score;
      points[black][white] += 1 - score;
      if (pairings.length % 100 === 0) console.error(`${total - pairings.length}/${total}`);
    }
    engine.dispose();
  }),
);

// Ajustement des Elo par maximum de vraisemblance, les ancres restant fixes.
const ratings = players.map((player) => player.anchor ?? 800);
for (let step = 0; step < 20000; step++) {
  players.forEach((player, i) => {
    if (player.anchor) return;
    let gradient = 0;
    let games = 0;
    players.forEach((_, j) => {
      const played = points[i][j] + points[j][i];
      games += played;
      gradient += points[i][j] - played / (1 + 10 ** ((ratings[j] - ratings[i]) / 400));
    });
    ratings[i] += (100 * gradient) / games;
  });
}

players.forEach((player, i) => {
  const details = players
    .map((other, j) => {
      const played = points[i][j] + points[j][i];
      return played ? `${other.name}: ${Math.round((100 * points[i][j]) / played)} %` : null;
    })
    .filter(Boolean);
  console.log(`${player.name.padEnd(8)} ${String(Math.round(ratings[i])).padStart(5)}   ${details.join(', ')}`);
});

await vite.close();
process.exit(0);
