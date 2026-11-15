// ============================================================
// PIPELINE AlphaZero — une commande pour démarrer OU reprendre l'entraînement
//
//   node tools/az/run.js [--generations 5] [--config ai/config/alphazero.json] [--quick]
//
// Étapes (état sauvegardé après chacune dans <root>/state.json → reprise exacte) :
//   0. meta.json (dimensions de l'encodage pour Python)
//   1. Amorçage (si aucun modèle) : parties planner contre planner → buffer/boot-*.jsonl.gz,
//      puis entraînement de la génération 1 (imitation + valeur).
//   2. Pour chaque génération : self-play (MCTS + meilleur réseau, Dirichlet, température)
//      → buffer/gen-XXXX-*.jsonl.gz ; entraînement à partir du meilleur checkpoint ;
//      gating : nouveau contre meilleur sur `gating.games` parties (camps alternés, même
//      composition par paire) → remplace le meilleur si score > threshold.
// Journal : <root>/log.jsonl ; historique (Elo par génération, pertes, parties/h) dans state.json.
// --quick : petits volumes pour vérifier le pipeline de bout en bout en quelques minutes.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadConfig, writeMeta, readState, writeState, logEvent, REPO } from './common.js';
import { runTasks } from './pool.js';
import { parseArgs } from '../arena.js';

const { o } = parseArgs(process.argv.slice(2));
// --quick : dossier séparé (<root>-quick) pour ne jamais mélanger avec le vrai entraînement
const cfg = loadConfig(o.config ? path.resolve(o.config) : undefined, { rootSuffix: o.quick ? '-quick' : '' });
if (o.quick) {
  Object.assign(cfg.bootstrap, { games: 6, trainSteps: 60 });
  Object.assign(cfg.selfplay, { gamesPerGen: 4, sims: 8 });
  Object.assign(cfg.train, { steps: 40 });
  Object.assign(cfg.gating, { games: 4, sims: 6 });
}
const generations = +(o.generations ?? 1);
const pad = n => String(n).padStart(4, '0');
const modelPath = g => path.join(cfg.paths.models, `gen-${pad(g)}`);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function train(gen, init, steps) {
  const out = modelPath(gen);
  log(`entraînement → gen-${pad(gen)} (${steps} pas, init ${init ? path.basename(init) : 'aléatoire'})`);
  const t = cfg.train;
  const args = ['train.py', '--data', cfg.paths.buffer, '--meta', cfg.paths.meta, '--out', out,
    '--steps', String(steps), '--batch', String(t.batch), '--lr', String(t.lr), '--window', String(t.window),
    '--channels', String(t.channels), '--blocks', String(t.blocks), '--seed', String(gen)];
  if (init) args.push('--init', init + '.pt');
  const r = spawnSync(cfg.python, args, { cwd: path.join(REPO, 'python', 'az'), stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`entraînement échoué (code ${r.status})`);
  const report = JSON.parse(fs.readFileSync(out + '.json', 'utf8'));
  return { model: out, report };
}

async function playGames(kind, count, extra, label) {
  const t0 = performance.now();
  const tasks = [];
  for (let i = 0; i < count; i++) tasks.push({ type: kind, cfg, ...extra(i) });
  const todo = tasks.filter(t => !t.out || !fs.existsSync(t.out)); // reprise : parties déjà écrites sautées
  let done = 0;
  const res = await runTasks(todo, cfg.workers, m => {
    done++;
    if (!m.ok) log(`✖ ${label} : ${m.error.split('\n')[0]}`);
    if (done % Math.max(1, Math.floor(todo.length / 10)) === 0 || done === todo.length) log(`  ${label} ${done}/${todo.length}`);
  });
  const ok = res.filter(r => r.ok);
  const hours = (performance.now() - t0) / 3600000;
  return { results: ok, failed: res.length - ok.length, gamesPerHour: hours > 0 ? Math.round(ok.length / hours) : 0, skipped: tasks.length - todo.length };
}

async function main() {
  writeMeta(cfg);
  const st = readState(cfg);
  log(`racine ${cfg.paths.root} — génération ${st.generation}, meilleur : ${st.best ? path.basename(st.best) : 'aucun'}`);

  // ── 1. Amorçage ──
  if (!st.best) {
    const b = await playGames('bootstrap', cfg.bootstrap.games, i => ({ seed: 100000 + i, out: path.join(cfg.paths.buffer, `boot-${pad(i)}.jsonl.gz`) }), 'amorçage');
    logEvent(cfg, { event: 'bootstrap', games: b.results.length, gamesPerHour: b.gamesPerHour });
    const { model, report } = train(1, null, cfg.bootstrap.trainSteps);
    st.generation = 1; st.best = model; st.bestElo = 0;
    st.history.push({ generation: 1, accepted: true, elo: 0, source: 'amorçage (imitation du planificateur)', train: report.history.at(-1), samples: report.samples, gamesPerHour: b.gamesPerHour });
    writeState(cfg, st);
    logEvent(cfg, { event: 'train', generation: 1, ...report.history.at(-1) });
  }

  for (let k = 0; k < generations; k++) {
    const gen = st.generation;
    const best = st.best;
    // ── 2a. Self-play ──
    log(`self-play génération ${gen} (${cfg.selfplay.gamesPerGen} parties, ${cfg.selfplay.sims} simulations/coup)`);
    const sp = await playGames('selfplay', cfg.selfplay.gamesPerGen, i => ({ seed: gen * 1000000 + i, model: best + '.onnx', out: path.join(cfg.paths.buffer, `gen-${pad(gen)}-${pad(i)}.jsonl.gz`) }), 'self-play');
    const wins = [0, 0, 0];
    for (const r of sp.results) wins[r.winner === null ? 2 : r.winner]++;
    logEvent(cfg, { event: 'selfplay', generation: gen, games: sp.results.length, gamesPerHour: sp.gamesPerHour, j1: wins[0], j2: wins[1], draws: wins[2] });

    // ── 2b. Entraînement ──
    const { model, report } = train(gen + 1, best, cfg.train.steps);
    logEvent(cfg, { event: 'train', generation: gen + 1, ...report.history.at(-1) });

    // ── 2c. Gating : nouveau contre meilleur ──
    log(`gating gen-${pad(gen + 1)} contre ${path.basename(best)} (${cfg.gating.games} parties)`);
    const gt = await playGames('match', cfg.gating.games, i => ({
      seed: 900000 + gen * 10000 + Math.floor(i / 2),
      players: i % 2 === 0 ? [model + '.onnx', best + '.onnx'] : [best + '.onnx', model + '.onnx'],
      sims: cfg.gating.sims,
    }), 'gating');
    let pts = 0;
    gt.results.forEach(r => {
      const newSide = r.id % 2 === 0 ? 0 : 1;
      pts += r.winner === null ? 0.5 : (r.winner === newSide ? 1 : 0);
    });
    const score = gt.results.length ? pts / gt.results.length : 0;
    const accepted = score > cfg.gating.threshold;
    const clamp = Math.min(0.99, Math.max(0.01, score));
    const elo = Math.round((st.bestElo || 0) + 400 * Math.log10(clamp / (1 - clamp)));
    log(`gating : score ${(100 * score).toFixed(1)} % → ${accepted ? 'ACCEPTÉ' : 'refusé'} (Elo estimé ${elo})`);
    st.generation = gen + 1;
    if (accepted) { st.best = model; st.bestElo = elo; }
    st.history.push({ generation: gen + 1, accepted, score, elo, train: report.history.at(-1), samples: report.samples,
      selfplayGames: sp.results.length, gamesPerHour: sp.gamesPerHour, gatingGames: gt.results.length });
    writeState(cfg, st);
    logEvent(cfg, { event: 'gating', generation: gen + 1, score, accepted, elo });
  }
  log('terminé. Meilleur modèle :', st.best);
}

main().catch(e => { console.error(e); process.exit(1); });
