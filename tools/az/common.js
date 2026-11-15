// ============================================================
// Pipeline AlphaZero — outils communs (configuration, chemins, échantillons, meta.json)
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  encodeState, actionIndex, C_PLANES, G_DIM, POLICY_SIZE, CELLS, STATIC_PLANES, ITEM_IDS,
} from '../../ai/nn/encode.js';

export const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function loadConfig(file = path.join(REPO, 'ai', 'config', 'alphazero.json'), { rootSuffix = '' } = {}) {
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  const root = c.root + rootSuffix;
  c.root = root;
  c.paths = {
    root,
    meta: path.join(root, 'meta.json'),
    buffer: path.join(root, 'buffer'),
    models: path.join(root, 'models'),
    gating: path.join(root, 'gating'),
    state: path.join(root, 'state.json'),
    log: path.join(root, 'log.jsonl'),
  };
  for (const d of [root, c.paths.buffer, c.paths.models, c.paths.gating]) fs.mkdirSync(d, { recursive: true });
  return c;
}

/** meta.json : dimensions + plans statiques, lus par python/az/train.py. */
export function writeMeta(cfg) {
  const enc = encodeState(dummyState());
  const stat = [];
  for (let i = 0; i < STATIC_PLANES * CELLS; i++) if (enc.planes[i] !== 0) stat.push([i, enc.planes[i]]);
  const meta = { C_PLANES, G_DIM, POLICY_SIZE, CELLS, STATIC_PLANES, N_ITEMS: ITEM_IDS.length, items: ITEM_IDS, static: stat };
  fs.writeFileSync(cfg.paths.meta, JSON.stringify(meta));
  return meta;
}

let _dummy = null;
import { newGame } from '../../engine/index.js';
import { randomSetup } from '../../ai/match.js';
function dummyState() { return (_dummy ??= newGame({ seed: 1, setup: randomSetup(1, ['solo', 'dpt']) })); }

/**
 * Échantillon compact : plans dynamiques en creux, vecteur global, cible de politique
 * (indices → probas), camp qui joue (le résultat z est ajouté en fin de partie).
 */
export function makeSample(state, policyPairs, legal = state.legalActions({ excludeGeneric: true })) {
  const enc = encodeState(state);
  // masque : indices de TOUTES les actions légales (le softmax d'entraînement porte sur elles)
  const m = [...new Set(legal.map(a => actionIndex(state, a, enc.me)).filter(k => k >= 0))];
  const p = [];
  for (let i = STATIC_PLANES * CELLS; i < enc.planes.length; i++) {
    const v = enc.planes[i];
    if (v !== 0) p.push([i, Math.round(v * 1000) / 1000]);
  }
  const pi = new Map();
  for (const [a, prob] of policyPairs) {
    const k = actionIndex(state, a, enc.me);
    if (k >= 0) pi.set(k, (pi.get(k) || 0) + prob);
  }
  const s = [...pi.values()].reduce((x, y) => x + y, 0) || 1;
  return {
    p, g: Array.from(enc.global, v => Math.round(v * 10000) / 10000),
    pi: [...pi].map(([k, v]) => [k, Math.round(v / s * 10000) / 10000]),
    m, me: enc.me,
  };
}

/** Écrit des échantillons (z déjà renseigné) dans un fichier .jsonl.gz. */
export function writeSamples(file, samples) {
  const body = samples.map(s => JSON.stringify({ p: s.p, g: s.g, pi: s.pi, m: s.m, z: s.z, w: s.w ?? 1 })).join('\n') + '\n';
  fs.writeFileSync(file, zlib.gzipSync(body));
}

/** Attribue le résultat final à chaque échantillon (point de vue du camp qui jouait). */
export function assignOutcome(samples, winner) {
  for (const s of samples) s.z = winner === null ? 0 : (winner === s.me ? 1 : -1);
  return samples;
}

export function readState(cfg) {
  try { return JSON.parse(fs.readFileSync(cfg.paths.state, 'utf8')); } catch { return { generation: 0, best: null, history: [] }; }
}
export function writeState(cfg, st) {
  const tmp = cfg.paths.state + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(st, null, 2));
  fs.renameSync(tmp, cfg.paths.state);
}
export function logEvent(cfg, ev) {
  fs.appendFileSync(cfg.paths.log, JSON.stringify({ t: new Date().toISOString(), ...ev }) + '\n');
}
