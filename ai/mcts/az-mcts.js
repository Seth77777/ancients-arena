// ============================================================
// MCTS AlphaZero (asynchrone : l'inférence ONNX l'est) — macro-actions, prior et valeur du
// réseau, bruit de Dirichlet à la racine, choix avec température, déterminisation du RNG.
//
//   const mcts = new AZMCTS({ net, rng, sims: 64 });
//   const { action, policy } = await mcts.decide(state, { noise: true, temperature: 1 });
//   // policy : [[action, proba des visites], ...] → cible d'entraînement
// Mêmes principes que ai/mcts/mcts.js (PUCT, arbre open-loop, actions refusées écartées),
// sans heuristique : le réseau fournit tout (c'est la boucle AlphaZero).
// ============================================================

import { Rng } from '../../engine/index.js';

class ANode {
  constructor() { this.edges = null; this.player = -1; this.N = 0; this.value = 0; }
}

/** Échantillon d'une loi Gamma(α, 1) (Marsaglia-Tsang ; α < 1 via le boost α+1). */
function gamma(rng, a) {
  if (a < 1) return gamma(rng, a + 1) * Math.pow(rng.next() || 1e-12, 1 / a);
  const d = a - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do {
      const u1 = rng.next() || 1e-12, u2 = rng.next();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng.next();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export class AZMCTS {
  /**
   * @param {object} o { net, rng, sims=64, cPuct=1.5, dirichletAlpha=0.3, dirichletEps=0.25,
   *                      determinizations=2, maxEdges=64 }
   */
  constructor(o) {
    this.net = o.net;
    this.rng = o.rng || new Rng(1);
    this.sims = o.sims ?? 64;
    this.cPuct = o.cPuct ?? 1.5;
    this.alpha = o.dirichletAlpha ?? 0.3;
    this.eps = o.dirichletEps ?? 0.25;
    this.determinizations = o.determinizations ?? 2;
    this.maxEdges = o.maxEdges ?? 64;
    this.stats = null;
  }

  async expand(node, s) {
    node.player = s.currentPlayer();
    const actions = s.legalActions({ excludeGeneric: true });
    const { priors, value } = await this.net.predict(s, actions);
    let edges = actions.map(a => ({ a, prior: priors.get(a), N: 0, W: 0, child: null }));
    edges.sort((x, y) => y.prior - x.prior);
    if (edges.length > this.maxEdges) edges = edges.slice(0, this.maxEdges);
    const sum = edges.reduce((t, e) => t + e.prior, 0) || 1;
    for (const e of edges) e.prior /= sum;
    node.edges = edges;
    return value; // pour le camp node.player
  }

  addNoise(node) {
    const g = node.edges.map(() => gamma(this.rng, this.alpha));
    const s = g.reduce((a, b) => a + b, 0) || 1;
    node.edges.forEach((e, i) => { e.prior = (1 - this.eps) * e.prior + this.eps * g[i] / s; });
  }

  select(node) {
    const sq = Math.sqrt(node.N + 1);
    let best = null, bu = -Infinity;
    for (const e of node.edges) {
      const q = e.N ? e.W / e.N : 0;     // valeurs dans [-1, 1]
      const u = q + this.cPuct * e.prior * sq / (1 + e.N);
      if (u > bu) { bu = u; best = e; }
    }
    return best;
  }

  /** Une simulation : descente, développement (réseau), rétropropagation. */
  async simulate(root, rootState, seed) {
    const s = rootState.clone();
    s.rng = new Rng(seed);
    let node = root;
    const path = [];
    let value, valuePlayer;
    for (let d = 0; d < 600; d++) {
      if (s.isTerminal()) {
        const w = s.winner();
        valuePlayer = 0; value = w === null ? 0 : (w === 0 ? 1 : -1);
        break;
      }
      if (!node.edges) { value = await this.expand(node, s); valuePlayer = node.player; break; }
      if (!node.edges.length) { value = 0; valuePlayer = 0; break; }
      const e = this.select(node);
      if (!s.apply(e.a)) { node.edges.splice(node.edges.indexOf(e), 1); d--; continue; }
      path.push({ node, e });
      node = e.child ??= new ANode();
    }
    root.N++;
    for (const { node: n, e } of path) {
      e.N++;
      e.W += n.player === valuePlayer ? value : -value;
      if (e.child) e.child.N++;
    }
  }

  /**
   * Décision à la racine.
   * @returns {{ action, policy: [action, proba][], value, sims }}
   */
  async decide(state, { noise = false, temperature = 0, sims = this.sims } = {}) {
    const t0 = performance.now();
    const root = new ANode();
    const rootValue = await this.expand(root, state.clone());
    if (!root.edges.length) return { action: { type: 'END_TURN' }, policy: [], value: rootValue, sims: 0 };
    if (noise) this.addNoise(root);
    const pool = Array.from({ length: Math.max(1, this.determinizations) }, () => this.rng.int(0x7fffffff));
    for (let i = 0; i < sims; i++) await this.simulate(root, state, pool[i % pool.length]);
    const total = root.edges.reduce((t, e) => t + e.N, 0) || 1;
    const policy = root.edges.filter(e => e.N > 0).map(e => [e.a, e.N / total]);
    let chosen;
    if (temperature > 0) {
      const w = root.edges.map(e => Math.pow(e.N, 1 / temperature));
      const sw = w.reduce((a, b) => a + b, 0);
      let r = this.rng.next() * sw;
      chosen = root.edges[root.edges.length - 1];
      for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) { chosen = root.edges[i]; break; } }
    } else {
      chosen = root.edges.reduce((b, e) => (e.N > b.N || (e.N === b.N && e.prior > b.prior) ? e : b));
    }
    const q = chosen.N ? chosen.W / chosen.N : rootValue;
    this.stats = { sims, ms: performance.now() - t0, edges: root.edges.length };
    return { action: chosen.a, policy, value: q, rootValue, sims, root };
  }
}
