// ============================================================
// GÉNÉRATEURS D'ARÊTES POUR LE MCTS — les deux granularités demandées
//
// A. MacroGenerator : une arête = UNE macro-action (déplacement complet, sort, attaque,
//    achat, fin de tour). Candidats élagués comme le planificateur (destinations utiles, sorts
//    proches d'une cible, meilleurs achats). Prior : softmax du gain d'évaluation à un coup
//    (chaque candidat est essayé sur un clone), END_TURN inclus.
// B. PlanGenerator : une arête = un PLAN DE TOUR complet (suite d'actions → END_TURN), tiré
//    des meilleurs plans du beam search (un par case de fin de tour). Prior : softmax de la
//    valeur des plans. L'arbre alterne alors « mon tour » / « réponse adverse ». La racine
//    reçoit une large part du budget (rootShare) pour que ses plans valent au moins ceux du
//    PlannerBot.
// Rollout (les deux modes) : avant d'évaluer une feuille, le tour en cours est terminé par le
// planificateur en version rapide (rolloutBudgetMs) → la valeur intègre la riposte immédiate.
// Les priors seront remplacés par la tête policy du réseau en Phase 5 (même interface).
// ============================================================

import { Evaluator } from '../eval/evaluate.js';

function softmax(values, temp) {
  const m = Math.max(...values);
  const ex = values.map(v => Math.exp((v - m) / temp));
  const s = ex.reduce((a, b) => a + b, 0);
  return ex.map(x => x / s);
}

/** Termine le tour du héros courant avec le plan rapide du planificateur. */
function rolloutTurn(planner, s, budgetMs) {
  if (s.isTerminal() || s.phase !== 'playing') return;
  const hero = s.currentHero;
  const plan = planner.plan(s, { timeBudgetMs: budgetMs, reroll: false });
  for (const a of plan.actions) {
    if (s.isTerminal() || s.currentHero !== hero) break;
    if (!s.apply(a, { trusted: true }) && s.currentHero === hero) { s.apply({ type: 'END_TURN' }); break; }
  }
}

export class MacroGenerator {
  constructor(planner, { priorTemp = 0.15, maxEdges = 24, rolloutBudgetMs = 8 } = {}) {
    this.name = 'macro';
    this.planner = planner;
    this.evaluator = planner.evaluator;
    this.priorTemp = priorTemp;
    this.maxEdges = maxEdges;
    this.rolloutBudgetMs = rolloutBudgetMs;
    if (rolloutBudgetMs > 0) this.rollout = s => rolloutTurn(this.planner, s, this.rolloutBudgetMs);
  }

  edges(s) {
    const me = s.currentPlayer();
    const cands = [...this.planner.candidates(s, s.currentHero), { type: 'END_TURN' }];
    const base = this.evaluator.evaluate(s, me);
    const scored = [];
    for (const a of cands) {
      if (a.type === 'END_TURN') { scored.push([a, base]); continue; }
      const c = s.clone();
      if (!c.apply(a, { trusted: true })) continue;  // refusée : pas d'arête
      scored.push([a, this.evaluator.evaluate(c, me)]);
    }
    scored.sort((x, y) => y[1] - x[1]);
    const kept = scored.slice(0, this.maxEdges);
    const pri = softmax(kept.map(x => x[1]), this.priorTemp);
    return kept.map(([a], i) => ({ actions: [a], prior: pri[i] }));
  }
}

export class PlanGenerator {
  // rolloutTurns = 2 : riposte adverse PUIS héros allié suivant (meilleur réglage mesuré)
  constructor(planner, { k = 6, planBudgetMs = 25, rootShare = 0.4, priorTemp = 0.2, rolloutBudgetMs = 10, rolloutTurns = 2 } = {}) {
    this.name = 'plan';
    this.planner = planner;
    this.k = k;
    this.planBudgetMs = planBudgetMs;
    this.rootShare = rootShare;
    this.priorTemp = priorTemp;
    this.rolloutBudgetMs = rolloutBudgetMs;
    this.rolloutTurns = rolloutTurns;
    if (rolloutBudgetMs > 0) {
      this.rollout = s => { for (let t = 0; t < this.rolloutTurns; t++) rolloutTurn(this.planner, s, this.rolloutBudgetMs); };
    }
  }

  edges(s, { depth = 0, budgetMs = 0 } = {}) {
    const budget = depth === 0 ? Math.max(this.planBudgetMs, this.rootShare * budgetMs) : this.planBudgetMs;
    const res = this.planner.plan(s, { timeBudgetMs: budget, topK: this.k, reroll: false });
    const plans = res.alternatives?.length ? res.alternatives : [];
    // le meilleur plan d'abord, sans doublon
    const seen = new Set();
    const uniq = [];
    for (const p of [{ actions: res.actions, value: res.value }, ...plans]) {
      const k = JSON.stringify(p.actions);
      if (!seen.has(k)) { seen.add(k); uniq.push(p); }
    }
    const pri = softmax(uniq.map(p => p.value), this.priorTemp);
    return uniq.map((p, i) => ({ actions: p.actions, prior: pri[i] }));
  }
}

export { Evaluator };
