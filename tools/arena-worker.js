// Worker de l'arène : joue les parties qu'on lui envoie et écrit leurs replays.
// Messages reçus : { type: 'game', index, seed, specs: [specJ1, specJ2], timeBudgetMs, replayDir }
// Messages envoyés : { type: 'result', index, ... } ou { type: 'crash', index, error, ... }
import { parentPort } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { playMatch, playMatchAsync } from '../ai/match.js';
import { createBot } from '../ai/registry.js';
import { AZNet } from '../ai/nn/net.js';

// Chargeur de réseaux ONNX (bots "az:model=...") — chargé à la demande, mis en cache
const require = createRequire(import.meta.url);
let ort = null;
const nets = new Map();
const loadNet = async file => {
  ort ??= require('onnxruntime-node');
  if (!nets.has(file)) nets.set(file, await AZNet.load(ort, file, { threads: 1 }));
  return nets.get(file);
};

parentPort.on('message', async msg => {
  if (msg.type !== 'game') return;
  const { index, seed, specs, timeBudgetMs, replayDir, meta, setup } = msg;
  const file = path.join(replayDir, `game-${String(index).padStart(5, '0')}.json`);
  const t0 = performance.now();
  try {
    const bots = specs.map(s => createBot(s, { loadNet }));
    const opts = { seed, timeBudgetMs, setup, meta: { index, ...meta } };
    const r = bots.some(b => b.async) ? await playMatchAsync(bots, opts) : playMatch(bots, opts);
    fs.writeFileSync(file, JSON.stringify(r.replay));
    parentPort.postMessage({
      type: 'result', index, seed, specs, winner: r.winner, turns: r.turns, actions: r.actions,
      illegal: r.illegal, thinkMs: r.thinkMs, decisions: r.decisions, ms: performance.now() - t0, file,
    });
  } catch (e) {
    // Plantage des règles ou d'un bot : on le signale sans arrêter l'arène, avec le replay
    // jusqu'au plantage (rejouable par fromReplay pour reproduire l'erreur)
    let crashFile = null;
    if (e && e.replay) {
      crashFile = path.join(replayDir, `crash-${String(index).padStart(5, '0')}.json`);
      e.replay.meta.stack = String(e.stack || e);
      fs.writeFileSync(crashFile, JSON.stringify(e.replay));
    }
    parentPort.postMessage({ type: 'crash', index, seed, specs, error: String(e && e.stack || e), ms: performance.now() - t0, file: crashFile });
  }
});
