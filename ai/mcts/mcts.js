// ============================================================
// MCTS PUCT (style AlphaZero) — noyau générique
//
// - Arêtes = suites d'actions fournies par un « générateur » (ai/mcts/generators.js) :
//   une macro-action (granularité A) ou un plan de tour complet (granularité B). Chaque
//   arête porte un PRIOR P (aujourd'hui heuristique/planificateur ; demain le réseau de
//   neurones de la Phase 5 — même interface).
// - Sélection : PUCT  Q + c·P·√N(parent)/(1+N), avec élargissement progressif (seules les
//   ⌈widenC·(N+1)^widenAlpha⌉ meilleures arêtes selon le prior sont ouvertes).
// - Aléatoire (critiques, placements) : chaque simulation re-tire le RNG de la racine
//   (déterminisation) ; l'arbre est « open-loop » : les statistiques d'une arête moyennent les
//   issues aléatoires. Pas d'information cachée dans ce jeu : rien d'autre à déterminiser.
// - Évaluation des feuilles : fonction d'évaluation (ai/eval) → probabilité de victoire
//   σ(v / valueScale) ; partie terminée : 1 / 0 / ½.
// - Table de transposition : les transitions DÉTERMINISTES (aucun tirage aléatoire consommé)
//   mènent à des nœuds partagés, indexés par le hash Zobrist de l'état.
// - Réutilisation de l'arbre entre deux décisions : reroot(actions jouées depuis).
// ============================================================

import { Rng, actionToString } from '../../engine/index.js';

export function actionKey(a) {
  return `${a.type}|${a.hero ?? ''}|${a.rune ?? ''}|${a.item ?? ''}|${a.spell ?? ''}|${a.target ?? ''}|${a.x ?? ''},${a.y ?? ''}|${a.dx ?? ''},${a.dy ?? ''}|${a.wolf ?? ''}`;
}

class Node {
  constructor() {
    this.edges = null;   // null = pas encore développé
    this.player = -1;    // camp qui choisit parmi les arêtes
    this.N = 0;
    this.value0 = 0.5;   // évaluation à la création (camp 0), sert de FPU
  }
}

export class MCTS {
  /**
   * @param {object} o
   * @param {object} o.generator   { edges(state) → [{ actions:[...], prior }], name }
   * @param {object} o.evaluator   Evaluator (ai/eval/evaluate.js)
   * @param {number} [o.cPuct=1.5]
   * @param {number} [o.valueScale=2]   v (unités héros) → P(victoire) = σ(v/valueScale)
   * @param {number} [o.widenC=2] [o.widenAlpha=0.5]  élargissement progressif
   * @param {boolean} [o.transpositions=true]
   * @param {number} [o.determinizations=0]  > 0 : nombres aléatoires communs (D graines fixes)
   * @param {Rng} [o.rng]
   */
  constructor(o) {
    this.gen = o.generator;
    this.evaluator = o.evaluator;
    this.cPuct = o.cPuct ?? 1.5;
    this.valueScale = o.valueScale ?? 2;
    this.widenC = o.widenC ?? 2;
    this.widenAlpha = o.widenAlpha ?? 0.5;
    this.useTT = o.transpositions ?? true;
    this.determinizations = o.determinizations ?? 0; // 0 = tirage neuf à chaque simulation
    this.rng = o.rng || new Rng(1);
    this.root = null;
    this.tt = new Map();
    this.stats = null;
  }

  /** Probabilité de victoire du camp 0 dans l'état s. */
  value0(s) {
    if (s.isTerminal()) { const w = s.winner(); return w === null ? 0.5 : (w === 0 ? 1 : 0); }
    const p = s.currentPlayer();
    const v = this.evaluator.evaluate(s, p >= 0 ? p : 0);
    const pv = 1 / (1 + Math.exp(-v / this.valueScale));
    return p === 1 ? 1 - pv : pv;
  }

  /**
   * Valeur d'une feuille. Si le générateur fournit un rollout (un tour joué par une politique
   * rapide), la feuille est évaluée APRÈS ce tour : chaque valeur intègre la riposte immédiate
   * du camp qui doit jouer, ce qui évite de comparer des feuilles « avant / après réponse ».
   */
  leafValue(s) {
    if (!s.isTerminal() && this.gen.rollout) {
      const c = s.clone();
      this.gen.rollout(c);
      return this.value0(c);
    }
    return this.value0(s);
  }

  /** Applique la suite d'actions d'une arête sur s ; false si la PREMIÈRE action est refusée. */
  applyEdge(s, edge) {
    const hero = s.currentHero;
    for (let i = 0; i < edge.actions.length; i++) {
      const a = edge.actions[i];
      if (s.isTerminal() || s.currentHero !== hero) break;      // le tour s'est terminé (mort...)
      // atomique pour la 1re action (on peut alors écarter l'arête) ; ensuite : plan qui
      // diverge à cause de l'aléatoire → on termine le tour proprement
      if (!s.apply(a, i === 0 ? undefined : { trusted: true })) {
        if (i === 0) return false;
        if (!s.isTerminal() && s.currentHero === hero) s.apply({ type: 'END_TURN' });
        break;
      }
    }
    return true;
  }

  expand(node, s, depth) {
    node.player = s.currentPlayer();
    const edges = this.gen.edges(s, { depth, budgetMs: this.budgetMs }).map(e => ({ actions: e.actions, prior: e.prior, N: 0, W: 0, child: null, key: e.actions.map(actionKey).join('>') }));
    const sum = edges.reduce((t, e) => t + e.prior, 0) || 1;
    for (const e of edges) e.prior /= sum;
    edges.sort((a, b) => b.prior - a.prior);
    node.edges = edges;
  }

  select(node) {
    const open = Math.min(node.edges.length, Math.ceil(this.widenC * Math.pow(node.N + 1, this.widenAlpha)));
    const sq = Math.sqrt(node.N + 1);
    const fpu = node.player === 1 ? 1 - node.value0 : node.value0; // valeur du nœud pour le camp qui choisit
    let best = null, bestU = -Infinity;
    for (let i = 0; i < open; i++) {
      const e = node.edges[i];
      const q = e.N ? e.W / e.N : fpu - 0.05;
      const u = q + this.cPuct * e.prior * sq / (1 + e.N);
      if (u > bestU) { bestU = u; best = e; }
    }
    return best;
  }

  /** Une simulation depuis la racine (état racine `rootState`, non modifié). */
  simulate(rootState, seed) {
    const s = rootState.clone();
    // déterminisation de l'aléatoire : graine fournie (nombres aléatoires communs) ou nouvelle
    s.rng = new Rng(seed ?? this.rng.int(0x7fffffff));
    let node = this.root;
    const path = [];
    let v0;
    for (let depth = 0; ; depth++) {
      if (s.isTerminal()) { v0 = this.value0(s); break; }
      if (!node.edges) {
        this.expand(node, s, depth);
        v0 = this.leafValue(s);
        node.value0 = v0;
        break;
      }
      if (!node.edges.length) { v0 = this.value0(s); break; }
      const e = this.select(node);
      const rngBefore = s.rng.state;
      if (!this.applyEdge(s, e)) {
        // action pseudo-légale refusée par les règles : arête retirée, on re-choisit
        node.edges.splice(node.edges.indexOf(e), 1);
        depth--;
        continue;
      }
      path.push({ node, e });
      if (!e.child) {
        if (this.useTT && s.rng.state === rngBefore) {
          const h = s.hash();
          e.child = this.tt.get(h) || new Node();
          this.tt.set(h, e.child);
        } else {
          e.child = new Node();
        }
      }
      node = e.child;
      if (depth > 400) { v0 = this.value0(s); break; }
    }
    // rétropropagation (valeur du point de vue du camp qui a choisi chaque arête)
    this.root.N++;
    for (const { node: n, e } of path) {
      e.N++;
      e.W += n.player === 1 ? 1 - v0 : v0;
      if (e.child && e.child !== this.root) e.child.N++;
    }
    return path.length;
  }

  /**
   * Recherche depuis `state` pendant timeBudgetMs (ou maxSims simulations).
   * Réutilise l'arbre si reroot() a été appelé avec succès juste avant.
   */
  search(state, { timeBudgetMs = 1000, maxSims = Infinity, minSims = 1 } = {}) {
    const t0 = performance.now();
    if (!this.root) { this.root = new Node(); this.tt.clear(); }
    this.budgetMs = timeBudgetMs;
    const deadline = t0 + timeBudgetMs;
    // Nombres aléatoires communs : D graines fixes pour toute la recherche, utilisées à tour de
    // rôle → deux arêtes sœurs sont comparées sous les mêmes tirages (moins de bruit)
    const pool = this.determinizations > 0 ? Array.from({ length: this.determinizations }, () => this.rng.int(0x7fffffff)) : null;
    let sims = 0, depthSum = 0;
    while (sims < maxSims && (sims < minSims || performance.now() < deadline)) {
      depthSum += this.simulate(state, pool ? pool[sims % pool.length] : undefined);
      sims++;
    }
    this.stats = { sims, ms: performance.now() - t0, avgDepth: sims ? depthSum / sims : 0, reused: this.reused || 0 };
    return this.root;
  }

  /** Arête la plus visitée de la racine. */
  bestEdge() {
    const edges = this.root?.edges || [];
    let best = null;
    for (const e of edges) if (!best || e.N > best.N || (e.N === best.N && e.prior > best.prior)) best = e;
    return best;
  }

  /**
   * Garde le sous-arbre atteint par `actions` (jouées depuis la dernière racine).
   * Renvoie true si l'arbre a pu être réutilisé.
   */
  reroot(actions) {
    let node = this.root;
    let i = 0;
    while (node && i < actions.length) {
      if (!node.edges) { node = null; break; }
      let next = null;
      for (const e of node.edges) {
        const n = e.actions.length;
        if (!e.child || i + n > actions.length) continue;
        let ok = true;
        for (let k = 0; k < n && ok; k++) ok = actionKey(e.actions[k]) === actionKey(actions[i + k]);
        if (ok) { next = e; break; }
      }
      if (!next) { node = null; break; }
      i += next.actions.length;
      node = next.child;
    }
    if (node && i === actions.length) { this.root = node; this.reused = node.N; return true; }
    this.root = null; this.reused = 0;
    return false;
  }

  /**
   * Analyse de la racine (Labo IA) : arêtes triées par visites, % de visites, valeur Q pour le
   * camp qui choisit, prior, et ligne principale prévue.
   */
  analysis(maxLines = 8) {
    const r = this.root;
    if (!r?.edges) return { player: -1, total: 0, edges: [], pv: [] };
    const total = r.edges.reduce((t, e) => t + e.N, 0) || 1;
    const edges = [...r.edges].sort((a, b) => b.N - a.N).slice(0, maxLines).map(e => ({
      actions: e.actions, label: e.actions.map(actionToString).join(' ; '),
      visits: e.N, share: e.N / total, q: e.N ? e.W / e.N : null, prior: e.prior,
    }));
    const pv = [];
    let n = r;
    for (let d = 0; d < 12 && n?.edges?.length; d++) {
      let b = null;
      for (const e of n.edges) if (!b || e.N > b.N) b = e;
      if (!b || !b.N) break;
      pv.push({ player: n.player, label: b.actions.map(actionToString).join(' ; '), visits: b.N, q: b.W / b.N });
      n = b.child;
    }
    const best = edges[0];
    return { player: r.player, total, winProb: best?.q ?? null, edges, pv };
  }
}
