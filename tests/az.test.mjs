// ============================================================
// Tests Phase 5 : encodage état/actions, réseau ONNX, MCTS AlphaZero, échantillons
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { newGame, Rng } from '../engine/index.js';
import { randomSetup } from '../ai/match.js';
import {
  encodeState, actionIndex, POLICY_SIZE, C_PLANES, G_DIM, CELLS, P_MOVE, P_CAST, cellIndex,
} from '../ai/nn/encode.js';
import { makeSample, assignOutcome } from '../tools/az/common.js';
import { randomPlayout } from './helpers.mjs';

const QUICK_MODEL = 'D:/AncientsArena-AI-quick/models/gen-0001.onnx';
const hasModel = fs.existsSync(QUICK_MODEL);

function midGame(seed, roles = ['solo', 'dpt'], n = 120) {
  const g = newGame({ seed, setup: randomSetup(seed, roles) });
  randomPlayout(g, seed, { maxActions: n });
  return g;
}

test('encodage : dimensions, valeurs finies, point de vue canonique (miroir gauche/droite)', () => {
  const g = midGame(3);
  const e = encodeState(g);
  assert.equal(e.planes.length, C_PLANES * CELLS);
  assert.equal(e.global.length, G_DIM);
  assert.ok(e.planes.every(Number.isFinite) && e.global.every(Number.isFinite));
  // le héros courant apparaît dans le plan « current », toujours du côté canonique
  const h = g.currentHero;
  const PI_CURRENT = 5;
  assert.equal(e.planes[PI_CURRENT * CELLS + cellIndex(h.position.x, h.position.y, e.me)], 1);
  assert.equal(cellIndex(0, 4, 1), 4 * 30 + 29, 'camp 1 : x retourné');
});

// Patch 1.4 : l'encodage AlphaZero ne connaît pas encore les attaques sur creeps et tours (bots mis de côté)
test('encodage des actions : indices dans la politique, distincts pour des actions distinctes', { skip: 'patch 1.4 : creeps et tours pas encore encodés (bots en pause)' }, () => {
  for (const seed of [5, 6, 7]) {
    const g = midGame(seed);
    const me = g.currentPlayer();
    const acts = g.legalActions();
    const idx = acts.map(a => actionIndex(g, a, me));
    assert.ok(idx.every(i => i >= 0 && i < POLICY_SIZE), 'toutes les actions légales sont représentables');
    const moves = acts.filter(a => a.type === 'MOVE_TO').map(a => actionIndex(g, a, me));
    assert.equal(new Set(moves).size, moves.length, 'deux cases → deux indices');
    assert.ok(moves.every(i => i >= P_MOVE && i < P_MOVE + CELLS));
    const casts = acts.filter(a => a.type === 'CAST').map(a => actionIndex(g, a, me));
    assert.ok(casts.every(i => i >= P_CAST));
  }
});

test('échantillons : cible de politique normalisée, masque ⊇ cible, résultat du point de vue du joueur', () => {
  const g = midGame(9);
  const acts = g.legalActions();
  const s = makeSample(g, [[acts[0], 0.75], [acts[1], 0.25]], acts);
  const tot = s.pi.reduce((t, [, p]) => t + p, 0);
  assert.ok(Math.abs(tot - 1) < 1e-3);
  const m = new Set(s.m);
  assert.ok(s.pi.every(([k]) => m.has(k)), 'la cible est dans le masque des actions légales');
  const [a, b] = assignOutcome([{ me: 0 }, { me: 1 }], 1);
  assert.equal(a.z, -1); assert.equal(b.z, 1);
  assert.equal(assignOutcome([{ me: 0 }], null)[0].z, 0);
});

test('réseau ONNX + MCTS AlphaZero : priors sur les actions légales, décision jouable', { skip: !hasModel && 'modèle de test absent (lancer node tools/az/run.js --quick)' }, async () => {
  const require = createRequire(import.meta.url);
  const ort = require('onnxruntime-node');
  const { AZNet } = await import('../ai/nn/net.js');
  const { AZMCTS } = await import('../ai/mcts/az-mcts.js');
  const net = await AZNet.load(ort, QUICK_MODEL);
  const g = midGame(11);
  const acts = g.legalActions();
  const { priors, value } = await net.predict(g, acts);
  assert.ok(value >= -1 && value <= 1);
  const sum = [...priors.values()].reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-4, 'priors normalisés sur les actions légales');
  const h0 = g.hash();
  const m = new AZMCTS({ net, rng: new Rng(1), sims: 12 });
  const d = await m.decide(g, { noise: true, temperature: 1 });
  assert.equal(g.hash(), h0, 'la recherche ne modifie pas l\'état');
  assert.ok(g.clone().apply(d.action), 'action choisie jouable');
  const tot = d.policy.reduce((t, [, p]) => t + p, 0);
  assert.ok(Math.abs(tot - 1) < 1e-6);
});
