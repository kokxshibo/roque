/**
 * Génère src/puzzles/puzzle-data.ts : des mats en 1 tirés de parties jouées par les bots de
 * l'application, du niveau débutant à 2200 Elo, depuis la position initiale.
 *
 * Chaque problème garde tous les coups qui y mènent : la position est donc atteignable.
 * On ne retient que les positions où exactement un coup donne mat.
 *
 *   node scripts/build-puzzles.mjs [--per-tier 100]
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const PER_TIER = Number(args[args.indexOf('--per-tier') + 1]) || 100;
const POOL = Math.ceil(PER_TIER * 4 * 2.5);
const MAX_GAMES = 20000;
const MAX_PLIES = 160;
const MIN_PLY = 6;
const PER_GAME = 3;
/** Pendule fictive des bots forts : environ 0,2 s par coup, comme en partie rapide. */
const QUICK_CLOCK = { remaining: 6000, increment: 0 };

const vite = await createServer({ root, server: { middlewareMode: true, ws: false, watch: null }, logLevel: 'error' });
const { UciEngine } = await vite.ssrLoadModule('/src/engine/uci.ts');
const { StockfishBot } = await vite.ssrLoadModule('/src/engine/bot.ts');
const { matingMoves, mateFeatures, difficulty, TIERS } = await vite.ssrLoadModule('/src/puzzles/mate.ts');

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
    return transport;
  });
}

/** Niveaux tirés au hasard : beaucoup de débutants, qui laissent des mats, et des joueurs solides. */
const randomElo = () => (Math.random() < 0.65 ? 250 + 50 * Math.floor(Math.random() * 22) : 1350 + 50 * Math.floor(Math.random() * 18));

const found = new Map();
let games = 0;

async function playGames(engine) {
  const bot = new StockfishBot(engine);
  const signal = new AbortController().signal;
  while (found.size < POOL && games < MAX_GAMES) {
    games += 1;
    const elo = { w: randomElo(), b: randomElo() };
    const chess = new Chess();
    const moves = [];
    let taken = 0;
    let lastTaken = -Infinity;
    while (!chess.isGameOver() && moves.length < MAX_PLIES) {
      if (moves.length >= MIN_PLY && taken < PER_GAME && moves.length - lastTaken >= 6) {
        const mates = matingMoves(chess);
        const key = chess.fen().split(' ').slice(0, 4).join(' ');
        if (mates.length === 1 && !found.has(key)) {
          found.set(key, { moves: [...moves], solution: mates[0] });
          taken += 1;
          lastTaken = moves.length;
        }
      }
      const uci = await bot.chooseMove({ elo: elo[chess.turn()], fen: chess.fen(), moves, clock: QUICK_CLOCK }, signal);
      moves.push(chess.move(uci).lan);
    }
    if (games % 50 === 0) console.error(`${games} parties, ${found.size} positions sur ${POOL}`);
  }
}

const engines = Array.from({ length: Math.max(1, availableParallelism() - 1) }, createEngine);
await Promise.all(engines.map(playGames));
engines.forEach((engine) => engine.dispose());

// Classement : on coupe la réserve en quatre paliers de difficulté de même taille.
const pool = [...found.values()].map((candidate) => {
  const chess = new Chess();
  for (const uci of candidate.moves) chess.move(uci);
  const features = mateFeatures(chess.fen(), candidate.solution);
  const loneKing = chess.board().flat().filter((square) => square && square.color !== chess.turn()).length === 1;
  return { ...candidate, turn: chess.turn(), score: difficulty(features), loneKing };
});
pool.sort((a, b) => a.score - b.score);

/** Mélange reproductible, pour que deux générations donnent le même tirage à réserve égale. */
let seed = 20261212;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const lines = [];
TIERS.forEach((tier, index) => {
  const band = pool.slice(Math.floor((index * pool.length) / 4), Math.floor(((index + 1) * pool.length) / 4));
  const chosen = [];
  for (const turn of ['w', 'b']) {
    // Un roi seul en face se mate trop mécaniquement : on en limite la part.
    const candidates = band.filter((item) => item.turn === turn).sort(() => random() - 0.5);
    const varied = candidates.filter((item) => !item.loneKing);
    const lone = candidates.filter((item) => item.loneKing).slice(0, Math.floor(PER_TIER * 0.1));
    chosen.push(...[...varied, ...lone].slice(0, PER_TIER / 2));
  }
  if (chosen.length < PER_TIER) throw new Error(`Palier ${tier} incomplet : ${chosen.length} problèmes.`);
  chosen.sort((a, b) => a.score - b.score);
  for (const item of chosen) lines.push(`  ['${tier}', '${item.moves.join(' ')}', '${item.solution}'],`);
  const scores = chosen.map((item) => item.score);
  console.log(`${tier} : ${chosen.length} problèmes, difficulté ${scores[0].toFixed(1)} à ${scores.at(-1).toFixed(1)}`);
});

writeFileSync(
  join(root, 'src/puzzles/puzzle-data.ts'),
  `// Fichier généré par scripts/build-puzzles.mjs : ne pas modifier à la main.\n` +
    `// Palier, coups depuis la position initiale, unique coup qui mate.\n` +
    `import type { Tier } from './mate';\n\n` +
    `const PUZZLES: readonly (readonly [Tier, string, string])[] = [\n${lines.join('\n')}\n];\n\nexport default PUZZLES;\n`,
);
console.log(`${games} parties jouées, ${pool.length} positions retenues.`);
await vite.close();
process.exit(0);
