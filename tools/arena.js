// ============================================================
// ARÈNE — confrontation de deux bots en ligne de commande
//
//   node tools/arena.js greedy random [--games 100] [--workers 4] [--seed 1] [--time 100]
//                       [--out arena] [--quiet] [--setup]
//
// --setup : compositions « miroir » tirées de la graine (pas de draft) ; les parties 2k et
//   2k+1 utilisent la même composition, camps inversés → la chance du draft est neutralisée.
// - Parties jouées en parallèle (worker_threads), camps alternés : les parties 2k et 2k+1
//   utilisent la même graine avec les camps inversés (réduit la variance).
// - Chaque partie est sauvegardée en replay : <out>/replays/<run>/game-XXXXX.json
//   (+ index.json du run ; crash-XXXXX.json si une partie plante).
// - Résultats cumulés de toutes les arènes : <out>/results.json ; classement Elo recalculé sur
//   l'ensemble et écrit dans <out>/ratings.json.
// ============================================================
import { Worker } from 'node:worker_threads';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addResult, computeRatings, wilson } from '../ai/elo.js';
import { createBot } from '../ai/registry.js';
import { randomSetup } from '../ai/match.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Identifiant d'un bot dans le classement Elo : la spécification, suffixée du budget de
 * réflexion pour les bots dont la force en dépend fortement (MCTS, AlphaZero). Le planner
 * n'est pas suffixé : son beam search s'arrête bien avant le budget (~35 ms par plan), et le
 * garder sous un seul nom maintient le classement connexe.
 */
export function eloId(spec, timeBudgetMs) {
  if (!timeBudgetMs) return spec;
  return /^(mcts|az)\b/.test(spec) ? `${spec}@${timeBudgetMs}ms` : spec;
}

export function parseArgs(argv) {
  const pos = [], o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      o[k] = v;
    } else pos.push(a);
  }
  return { pos, o };
}

/**
 * Lance une arène (utilisable aussi depuis du code : tests, scripts).
 * @returns {Promise<object>} résumé du run
 */
export async function runArena({ botA, botB, games = 100, workers, seed = 1, timeBudgetMs, out = path.join(ROOT, 'arena'), quiet = false, onProgress, mirror = false }) {
  createBot(botA); createBot(botB); // vérifie les noms avant de lancer quoi que ce soit
  const nWorkers = Math.max(1, Math.min(workers ?? Math.max(1, os.cpus().length - 1), games));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const runId = `${stamp}_${botA}_vs_${botB}`.replace(/[^\w.-]+/g, '_');
  const replayDir = path.join(out, 'replays', runId);
  fs.mkdirSync(replayDir, { recursive: true });

  const tasks = [];
  for (let i = 0; i < games; i++) {
    const specs = i % 2 === 0 ? [botA, botB] : [botB, botA];
    const pairSeed = (seed + Math.floor(i / 2)) >>> 0;
    // Miroir : même composition pour la paire de parties, chaque bot joue chaque équipe
    const setup = mirror ? randomSetup(pairSeed) : null;
    tasks.push({ type: 'game', index: i, seed: pairSeed, specs, timeBudgetMs, replayDir, setup, meta: { run: runId, mirror } });
  }
  const results = [], crashes = [];
  const t0 = performance.now();
  await new Promise((resolve, reject) => {
    let next = 0, done = 0, alive = 0;
    for (let w = 0; w < nWorkers; w++) {
      const worker = new Worker(new URL('./arena-worker.js', import.meta.url));
      alive++;
      const feed = () => { if (next < tasks.length) worker.postMessage(tasks[next++]); else worker.terminate(); };
      worker.on('message', m => {
        (m.type === 'crash' ? crashes : results).push(m);
        done++;
        if (m.type === 'crash' && !quiet) console.error(`\n✖ partie ${m.index} (graine ${m.seed}) a planté : ${m.error.split('\n')[0]}${m.file ? `\n  replay : ${m.file}` : ''}`);
        if (onProgress) onProgress(done, games);
        else if (!quiet) process.stdout.write(`\r  ${done}/${games} parties`);
        feed();
      });
      worker.on('error', reject);
      worker.on('exit', () => { if (--alive === 0) resolve(); });
      feed();
    }
  });
  if (!quiet && !onProgress) process.stdout.write('\n');
  const elapsed = (performance.now() - t0) / 1000;

  // ── Bilan du point de vue de A ──
  const s = { wins: 0, draws: 0, losses: 0, asP1: { w: 0, d: 0, l: 0 }, asP2: { w: 0, d: 0, l: 0 } };
  let turns = 0, thinkA = 0, decA = 0, thinkB = 0, decB = 0;
  for (const r of results) {
    const aSide = r.index % 2 === 0 ? 0 : 1; // parties paires : A en J1
    const side = aSide === 0 ? s.asP1 : s.asP2;
    if (r.winner === null) { s.draws++; side.d++; } else if (r.winner === aSide) { s.wins++; side.w++; } else { s.losses++; side.l++; }
    turns += r.turns;
    thinkA += r.thinkMs[aSide]; decA += r.decisions[aSide];
    thinkB += r.thinkMs[1 - aSide]; decB += r.decisions[1 - aSide];
  }
  const n = results.length, points = s.wins + s.draws / 2;
  const [lo, hi] = wilson(points, n);

  // ── Résultats cumulés + Elo ──
  fs.mkdirSync(out, { recursive: true });
  const resultsFile = path.join(out, 'results.json');
  const table = fs.existsSync(resultsFile) ? JSON.parse(fs.readFileSync(resultsFile, 'utf8')) : {};
  for (const r of results) {
    if (r.specs[0] === r.specs[1]) continue; // un bot contre lui-même n'informe pas le classement
    const id = s => eloId(s, timeBudgetMs);
    addResult(table, id(r.specs[0]), id(r.specs[1]), r.winner === null ? null : id(r.specs[r.winner]));
  }
  fs.writeFileSync(resultsFile, JSON.stringify(table, null, 2));
  const ratings = computeRatings(table);
  fs.writeFileSync(path.join(out, 'ratings.json'), JSON.stringify({ updated: new Date().toISOString(), ratings }, null, 2));

  const summary = {
    run: runId, botA, botB, games: n, crashes: crashes.length, seed, mirror, timeBudgetMs: timeBudgetMs ?? null,
    workers: nWorkers, elapsedS: +elapsed.toFixed(1), gamesPerHour: Math.round(n / elapsed * 3600),
    winRateA: n ? points / n : 0, ci95: [lo, hi], ...s, avgTurns: n ? turns / n : 0,
    msPerDecision: { [botA]: decA ? thinkA / decA : 0, [botB]: decB ? thinkB / decB : 0 },
    replayDir, ratings,
  };
  fs.writeFileSync(path.join(replayDir, 'index.json'), JSON.stringify({
    ...summary, games: results.sort((a, b) => a.index - b.index).map(r => ({
      index: r.index, seed: r.seed, p1: r.specs[0], p2: r.specs[1], winner: r.winner === null ? null : r.specs[r.winner],
      turns: r.turns, actions: r.actions, file: path.basename(r.file),
    })), crashList: crashes.map(c => ({ index: c.index, seed: c.seed, error: c.error.split('\n')[0], file: c.file && path.basename(c.file) })),
  }, null, 2));
  return summary;
}

export function printSummary(r) {
  const pct = x => (100 * x).toFixed(1) + ' %';
  console.log(`\n${r.botA} contre ${r.botB} — ${r.games} parties (${r.workers} workers, ${r.elapsedS} s, ${r.gamesPerHour} parties/h)`);
  console.log(`  ${r.botA} : ${r.wins} V / ${r.draws} N / ${r.losses} D  → score ${pct(r.winRateA)}  [IC95 ${pct(r.ci95[0])} – ${pct(r.ci95[1])}]`);
  console.log(`  en J1 : ${r.asP1.w}V ${r.asP1.d}N ${r.asP1.l}D   en J2 : ${r.asP2.w}V ${r.asP2.d}N ${r.asP2.l}D   durée moyenne ${r.avgTurns.toFixed(1)} tours`);
  console.log(`  réflexion par décision : ${Object.entries(r.msPerDecision).map(([b, ms]) => `${b} ${ms.toFixed(2)} ms`).join(', ')}`);
  if (r.crashes) console.log(`  ⚠ ${r.crashes} partie(s) plantée(s) — voir crash-*.json dans ${r.replayDir}`);
  console.log(`  replays : ${r.replayDir}`);
  console.log('\nClassement Elo (toutes arènes confondues) :');
  for (const x of r.ratings) console.log(`  ${String(x.elo).padStart(5)}  ${x.bot.padEnd(28)} ${String(x.games).padStart(6)} parties, score ${pct(x.score)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { pos, o } = parseArgs(process.argv.slice(2));
  if (pos.length < 2) {
    console.log('Usage : node tools/arena.js <botA> <botB> [--games 100] [--workers N] [--seed 1] [--time ms] [--out arena]');
    process.exit(1);
  }
  const summary = await runArena({
    botA: pos[0], botB: pos[1], games: +(o.games ?? 100), workers: o.workers ? +o.workers : undefined,
    seed: +(o.seed ?? 1), timeBudgetMs: o.time ? +o.time : undefined, out: o.out ? path.resolve(o.out) : undefined,
    quiet: !!o.quiet, mirror: !!o.setup,
  });
  printSummary(summary);
}
