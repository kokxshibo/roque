/**
 * Régénère src/review/theory-data.ts : les empreintes de toutes les positions traversées
 * par les ouvertures de Lichess (domaine public), via le paquet chess-openings-graph.
 *
 *   node scripts/build-theory.mjs
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { rawGraph } from 'chess-openings-graph';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({ root, server: { middlewareMode: true, ws: false, watch: null }, logLevel: 'error' });
const { hashPosition } = await vite.ssrLoadModule('/src/review/theory.ts');

const known = new Map();
const openings = Object.values(rawGraph);
for (const { pgn } of openings) {
  const chess = new Chess();
  for (const san of pgn.replace(/\d+\.+\s*/g, '').split(/\s+/)) {
    chess.move(san);
    const position = chess.fen().split(' ').slice(0, 4).join(' ');
    const hash = hashPosition(position);
    if (known.has(hash) && known.get(hash) !== position) throw new Error(`Collision d'empreintes : ${position}`);
    known.set(hash, position);
  }
}

const data = Buffer.from(Uint32Array.from([...known.keys()].sort((a, b) => a - b)).buffer).toString('base64');
writeFileSync(
  `${root}src/review/theory-data.ts`,
  `// Fichier généré par scripts/build-theory.mjs : ne pas modifier à la main.\nexport default '${data}';\n`,
);
console.log(`${openings.length} ouvertures, ${known.size} positions, ${Math.round(data.length / 1024)} Ko`);
await vite.close();
process.exit(0);
