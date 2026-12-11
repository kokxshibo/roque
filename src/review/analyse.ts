import { Chess } from 'chess.js';
import { START_FEN, turnOf } from '../chess/board';
import { detectResult } from '../chess/outcome';
import { orient, winChance, type Score, type Verdict } from '../engine/score';
import type { Line, SearchRequest, SearchResult } from '../engine/uci';
import type { PlayedMove } from '../game/types';
import { gameAccuracy } from './accuracy';
import { chanceFor, chanceLost, gradeMove, mateFor } from './grade';
import { findForcedMate } from './mate';
import { countTheoryPlies } from './theory';
import { REVIEW_VERSION, type GameReview, type ReviewedPosition, type Variation } from './types';

export interface Searcher {
  search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResult>;
}

const CHOICES = 3;
const OPTIONS = { MultiPV: CHOICES };
/** Premier passage sur toute la partie, puis vérification approfondie des moments qui comptent. */
const SURVEY = { depth: 14, movetime: 800 };
const VERIFY = { depth: 19, movetime: 1300 };
/** Analyse d'un coup joué à la main pendant la relecture : une seule position, assez vite pour du direct. */
const LIVE = { depth: 18, movetime: 1500 };
/** Part de la barre de progression attribuée au premier passage. */
const SURVEY_SHARE = 0.6;
/** Longueur maximale des mats cherchés par suites d'échecs, en coups. */
const FORCED_MATE = 5;
/** Longueur des variantes conservées, sauf mats. */
const VARIATION_PLIES = 12;

interface AnalyseOptions {
  signal: AbortSignal;
  /** Avancement, de 0 à 1. */
  onProgress?: (progress: number) => void;
}

/** Analyse complète d'une partie, répartie sur plusieurs moteurs. */
export async function analyseGame(
  moves: readonly PlayedMove[],
  engines: readonly Searcher[],
  { signal, onProgress }: AnalyseOptions,
): Promise<GameReview> {
  const uci = moves.map((move) => move.uci);
  const fens = [START_FEN, ...moves.map((move) => move.fen)];
  const ending = finalVerdict(uci);
  const positions: ReviewedPosition[] = fens.map(() => ({ verdict: { kind: 'drawn' }, choices: [] }));
  if (ending) positions[moves.length] = { verdict: ending, choices: [] };
  const searchable = fens.map((_, ply) => ply).filter((ply) => !ending || ply < moves.length);

  const study = async (plies: readonly number[], limit: SearchRequest['limit'], from: number, to: number) => {
    let done = 0;
    await shareBackwards(plies, engines, async (engine, ply) => {
      const played = uci.slice(0, ply);
      const { lines } = await engine.search({ moves: played, options: OPTIONS, limit }, signal);
      positions[ply] = await reviewPosition(engine, fens[ply]!, played, lines, signal);
      done += 1;
      onProgress?.(from + ((to - from) * done) / plies.length);
    });
  };

  // Le chercheur de mats tourne sur le fil principal pendant que les moteurs travaillent.
  const forcedMates = searchForcedMates(fens, searchable, signal);
  forcedMates.catch(() => undefined);
  await study(searchable, SURVEY, 0, SURVEY_SHARE);
  const critical = criticalPlies(moves, positions).filter((ply) => searchable.includes(ply));
  await study(critical, VERIFY, SURVEY_SHARE, 1);
  for (const [ply, mate] of await forcedMates) {
    const turn = turnOf(fens[ply]!);
    const known = mateFor(positions[ply]!.verdict, turn);
    if (known === null || Math.ceil(mate.length / 2) < known) {
      positions[ply] = withChoice(positions[ply]!, mate, mateVerdict(mate, turn), fens[ply]!);
    }
  }
  reconcile(moves, fens, positions);
  onProgress?.(1);

  const theory = await countTheoryPlies(fens.slice(1));
  const grades = moves.map((move, i) =>
    gradeMove({
      move,
      fenBefore: fens[i]!,
      before: positions[i]!,
      after: positions[i + 1]!,
      previous:
        i > 0 ? { move: moves[i - 1]!, lost: chanceLost(moves[i - 1]!, positions[i - 1]!, positions[i]!) } : null,
      inTheory: i < theory,
    }),
  );
  return {
    version: REVIEW_VERSION,
    positions,
    grades,
    accuracy: gameAccuracy(positions.map(({ verdict }) => winChance(verdict))),
  };
}

/** Verdict imposé par les règles sur la position finale, s'il y en a un. */
function finalVerdict(uci: readonly string[]): Verdict | null {
  const chess = new Chess();
  for (const move of uci) chess.move(move);
  const result = detectResult(chess);
  if (!result) return null;
  return result.winner ? { kind: 'mated', winner: result.winner } : { kind: 'drawn' };
}

async function searchForcedMates(
  fens: readonly string[],
  plies: readonly number[],
  signal: AbortSignal,
): Promise<Map<number, string[]>> {
  const mates = new Map<number, string[]>();
  for (const ply of plies) {
    const mate = await findForcedMate(fens[ply]!, FORCED_MATE, signal);
    if (mate) mates.set(ply, mate);
  }
  return mates;
}

const BLOCK = 6;

/**
 * Répartit les positions entre les moteurs, par blocs et de la fin vers le début. Chaque moteur
 * garde en mémoire ce qu'il vient de voir : en remontant la partie, il sait déjà ce qui suit.
 */
async function shareBackwards(
  plies: readonly number[],
  engines: readonly Searcher[],
  work: (engine: Searcher, ply: number) => Promise<void>,
): Promise<void> {
  const ordered = [...plies].sort((a, b) => b - a);
  const blocks: number[][] = [];
  for (let i = 0; i < ordered.length; i += BLOCK) blocks.push(ordered.slice(i, i + BLOCK));
  await Promise.all(
    engines.map(async (engine) => {
      for (let block = blocks.shift(); block; block = blocks.shift()) {
        for (const ply of block) await work(engine, ply);
      }
    }),
  );
}

const mateVerdict = (line: readonly string[], color: 'w' | 'b'): Verdict =>
  orient({ kind: 'mate', value: Math.ceil(line.length / 2) }, color);

/** Ajoute ou remplace un choix, puis reclasse. */
function withChoice(position: ReviewedPosition, moves: string[], verdict: Verdict, fen: string): ReviewedPosition {
  const turn = turnOf(fen);
  const choices = [{ moves, verdict }, ...position.choices.filter((choice) => choice.moves[0] !== moves[0])]
    .sort((a, b) => rank(b.verdict, turn) - rank(a.verdict, turn))
    .slice(0, CHOICES);
  return { verdict: choices[0]!.verdict, choices };
}

/**
 * Recoupe chaque position avec la suivante, de la fin vers le début. Si l'évaluation du coup joué
 * s'avère très différente de ce que le moteur en pensait un coup plus tôt, la plus récente, donc
 * la plus profonde, l'emporte.
 */
function reconcile(moves: readonly PlayedMove[], fens: readonly string[], positions: ReviewedPosition[]): void {
  for (let i = moves.length - 1; i >= 0; i--) {
    positions[i] = crossCheck(moves[i]!, fens[i]!, positions[i]!, positions[i + 1]!);
  }
}

/**
 * Corrige la position avant un coup d'après l'analyse de la position qui le suit, plus
 * profonde pour ce coup-là. Renvoie la position inchangée si les deux analyses s'accordent.
 */
export function crossCheck(
  move: PlayedMove,
  fenBefore: string,
  before: ReviewedPosition,
  after: ReviewedPosition,
): ReviewedPosition {
  if (!before.choices.length) return before;
  const seen = before.choices.find((choice) => choice.moves[0] === move.uci);
  const actual = chanceFor(after.verdict, move.color);
  const expected = chanceFor((seen ?? before.choices.at(-1)!).verdict, move.color);
  const mateAhead = mateFor(after.verdict, move.color) !== null && mateFor(before.verdict, move.color) === null;
  const outdated = seen ? Math.abs(actual - expected) >= DISAGREEMENT : actual - expected >= DISAGREEMENT;
  if (!outdated && !mateAhead) return before;
  const line = [move.uci, ...(after.choices[0]?.moves ?? [])];
  return withChoice(before, line, beforeMove(after.verdict, move.color), fenBefore);
}

/**
 * Analyse d'une position atteinte en dehors de la partie, avec les mêmes garde-fous que le
 * bilan : variantes de mat complétées, mats par échecs vérifiés exhaustivement.
 */
export async function examinePosition(
  engine: Searcher,
  played: readonly string[],
  signal: AbortSignal,
): Promise<ReviewedPosition> {
  const chess = new Chess();
  for (const uci of played) chess.move(uci);
  const result = detectResult(chess);
  if (result) {
    return { verdict: result.winner ? { kind: 'mated', winner: result.winner } : { kind: 'drawn' }, choices: [] };
  }
  const fen = chess.fen();
  const turn = turnOf(fen);
  const { lines } = await engine.search({ moves: played, options: OPTIONS, limit: LIVE }, signal);
  const position = await reviewPosition(engine, fen, played, lines, signal);
  if (mateFor(position.verdict, turn) !== null) return position;
  const mate = await findForcedMate(fen, FORCED_MATE, signal);
  return mate ? withChoice(position, mate, mateVerdict(mate, turn), fen) : position;
}

/** Écart de chances de gain au-delà duquel deux évaluations se contredisent. */
const DISAGREEMENT = 0.08;

/** Verdict d'une position vu un coup plus tôt, avant que `color` ne joue. */
function beforeMove(verdict: Verdict, color: 'w' | 'b'): Verdict {
  if (verdict.kind === 'mated') return orient({ kind: 'mate', value: 1 }, color);
  // Celui qui mate joue ce coup en plus ; pour celui qui subit, le compte ne change pas.
  if (verdict.kind === 'mate' && mateFor(verdict, color) !== null) {
    return { kind: 'mate', value: verdict.value + (color === 'w' ? 1 : -1) };
  }
  return verdict;
}

/**
 * Positions à revoir plus en profondeur : celles qui entourent un coup coûteux, un seul bon
 * coup ou un mat. Une note sévère ou flatteuse ne repose jamais sur le seul premier passage.
 */
function criticalPlies(moves: readonly PlayedMove[], positions: readonly ReviewedPosition[]): number[] {
  const plies = new Set<number>();
  moves.forEach((move, i) => {
    const [before, after] = [positions[i]!, positions[i + 1]!];
    const [first, second] = before.choices;
    const gap =
      first && second ? chanceFor(first.verdict, move.color) - chanceFor(second.verdict, move.color) : 0;
    const mateChanged = (before.verdict.kind === 'mate') !== (after.verdict.kind === 'mate' || after.verdict.kind === 'mated');
    // L'écart brut, et non le coût du coup : il trahit aussi un premier choix mal évalué.
    const swing = Math.abs(chanceFor(before.verdict, move.color) - chanceFor(after.verdict, move.color));
    if (swing >= 0.035 || gap >= 0.12 || mateChanged) {
      plies.add(i);
      plies.add(i + 1);
    }
  });
  return [...plies].sort((a, b) => a - b);
}

async function reviewPosition(
  engine: Searcher,
  fen: string,
  played: readonly string[],
  lines: readonly Line[],
  signal: AbortSignal,
): Promise<ReviewedPosition> {
  if (!lines.length) throw new Error('Le moteur n’a rien renvoyé pour une position.');
  const turn = turnOf(fen);
  const choices: Variation[] = [];
  for (const line of lines) {
    if (line.score.kind === 'mate') {
      const mate = await completeMate(engine, fen, played, line, signal);
      choices.push({ moves: mate.moves, verdict: orient(mate.score, turn) });
    } else {
      choices.push({ moves: line.pv.slice(0, VARIATION_PLIES), verdict: orient(line.score, turn) });
    }
  }
  // Compléter un mat peut révéler qu'il est plus court qu'annoncé : on reclasse.
  choices.sort((a, b) => rank(b.verdict, turn) - rank(a.verdict, turn));
  return { verdict: choices[0]!.verdict, choices };
}

/** Ordonne les verdicts pour `color` : mats donnés (du plus court au plus long), avantage, mats subis. */
function rank(verdict: Verdict, color: 'w' | 'b'): number {
  if (verdict.kind === 'drawn') return 0;
  if (verdict.kind === 'cp') return color === 'w' ? verdict.value : -verdict.value;
  if (verdict.kind !== 'mate') return 0;
  const value = color === 'w' ? verdict.value : -verdict.value;
  return value > 0 ? 1_000_000 - value : -1_000_000 - value;
}

const MATE_EXTENSIONS = 12;

/**
 * Le moteur annonce parfois un mat sans en donner tous les coups. On prolonge la variante
 * jusqu'au mat sur l'échiquier, et on en déduit le nombre de coups réellement montrés.
 */
export async function completeMate(
  engine: Searcher,
  fen: string,
  played: readonly string[],
  line: Pick<Line, 'pv' | 'score'>,
  signal?: AbortSignal,
): Promise<{ moves: string[]; score: Score }> {
  const chess = new Chess(fen);
  const moves: string[] = [];
  const attacker = line.score.value > 0 ? chess.turn() : chess.turn() === 'w' ? 'b' : 'w';
  const append = (pv: readonly string[]) => {
    for (const uci of pv) {
      chess.move(uci);
      moves.push(uci);
      if (chess.isGameOver()) break;
    }
  };
  append(line.pv);
  for (let i = 0; i < MATE_EXTENSIONS && !chess.isGameOver(); i++) {
    const { lines } = await engine.search(
      { moves: [...played, ...moves], options: { MultiPV: 1 }, limit: { depth: 24, movetime: 2000 } },
      signal,
    );
    const next = lines[0];
    if (!next || next.score.kind !== 'mate') break;
    append(next.pv);
  }
  if (!chess.isCheckmate() || chess.turn() === attacker) return { moves, score: line.score };
  const length = Math.ceil(moves.length / 2);
  return { moves, score: { kind: 'mate', value: line.score.value > 0 ? length : -length } };
}
