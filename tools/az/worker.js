// Worker du pipeline AlphaZero : parties d'amorçage, de self-play et de gating.
import { parentPort } from 'node:worker_threads';
import path from 'node:path';
import { createRequire } from 'node:module';
import { newGame, Rng } from '../../engine/index.js';
import { randomSetup } from '../../ai/match.js';
import { createBot } from '../../ai/registry.js';
import { AZNet } from '../../ai/nn/net.js';
import { AZMCTS } from '../../ai/mcts/az-mcts.js';
import { makeSample, assignOutcome, writeSamples } from './common.js';

const require = createRequire(import.meta.url);
const ort = require('onnxruntime-node');
const nets = new Map();
async function getNet(file) {
  if (!nets.has(file)) nets.set(file, await AZNet.load(ort, file, { threads: 1 }));
  return nets.get(file);
}

const END = { type: 'END_TURN' };

/** Amorçage : planner contre planner (ε-aléatoire), cible = action choisie (one-hot). */
async function bootstrap({ seed, cfg, out }) {
  const g = newGame({ seed, setup: randomSetup(seed, cfg.format.roles) });
  const bots = [createBot('planner'), createBot('planner')];
  bots.forEach((b, i) => b.newGame(seed * 2 + i));
  const rng = new Rng(seed ^ 0x5bd1e995);
  const samples = [];
  let n = 0;
  while (!g.isTerminal() && n < cfg.selfplay.maxActions) {
    let a = bots[g.currentPlayer()].chooseAction(g, { timeBudgetMs: cfg.bootstrap.plannerBudgetMs });
    if (rng.next() < cfg.bootstrap.epsilon) {
      const acts = g.legalActions({ excludeGeneric: true });
      const r = acts[rng.int(acts.length)];
      if (g.clone().apply(r)) a = r;
    }
    samples.push(makeSample(g, [[a, 1]]));
    if (!g.apply(a)) g.apply(END);
    n++;
  }
  const winner = g.isTerminal() ? g.winner() : null;
  writeSamples(out, assignOutcome(samples, winner));
  return { winner, turns: g.globalTurn, samples: samples.length };
}

/** Self-play : MCTS + réseau des deux côtés, bruit de Dirichlet, température en début de partie. */
async function selfplay({ seed, cfg, model, out }) {
  const net = await getNet(model);
  const sp = cfg.selfplay;
  const mcts = new AZMCTS({ net, rng: new Rng(seed), sims: sp.sims, cPuct: sp.cPuct, dirichletAlpha: sp.dirichletAlpha, dirichletEps: sp.dirichletEps, determinizations: sp.determinizations });
  const g = newGame({ seed, setup: randomSetup(seed, cfg.format.roles) });
  const samples = [];
  let n = 0;
  while (!g.isTerminal() && n < sp.maxActions) {
    const d = await mcts.decide(g, { noise: true, temperature: n < sp.tempActions ? 1 : 0 });
    samples.push(makeSample(g, d.policy));
    if (!g.apply(d.action)) g.apply(END);
    n++;
  }
  const winner = g.isTerminal() ? g.winner() : null;
  writeSamples(out, assignOutcome(samples, winner));
  return { winner, turns: g.globalTurn, samples: samples.length, inferMs: net.ms / Math.max(1, net.calls) };
}

/**
 * Partie de gating / d'évaluation : players[i] = chemin .onnx (MCTS + réseau) ou spécification
 * de bot du registre (ex. "planner"). Pas de bruit, température 0.
 */
async function match({ seed, cfg, players, sims }) {
  const g = newGame({ seed, setup: randomSetup(seed, cfg.format.roles) });
  const agents = await Promise.all(players.map(async (p, i) => {
    if (p.endsWith('.onnx')) return { mcts: new AZMCTS({ net: await getNet(p), rng: new Rng(seed * 3 + i), sims, determinizations: cfg.selfplay.determinizations }) };
    const bot = createBot(p); bot.newGame(seed * 3 + i); return { bot };
  }));
  let n = 0;
  while (!g.isTerminal() && n < cfg.selfplay.maxActions) {
    const ag = agents[g.currentPlayer()];
    const a = ag.mcts ? (await ag.mcts.decide(g, {})).action : ag.bot.chooseAction(g, { timeBudgetMs: cfg.bootstrap.plannerBudgetMs });
    if (!g.apply(a)) g.apply(END);
    n++;
  }
  return { winner: g.isTerminal() ? g.winner() : null, turns: g.globalTurn };
}

const TASKS = { bootstrap, selfplay, match };
parentPort.on('message', async msg => {
  const t0 = performance.now();
  try {
    const r = await TASKS[msg.type](msg);
    parentPort.postMessage({ ok: true, id: msg.id, ms: performance.now() - t0, ...r });
  } catch (e) {
    parentPort.postMessage({ ok: false, id: msg.id, error: String(e && e.stack || e) });
  }
});
void path;
