// ============================================================
// PlannerBot — planifie le tour complet de chaque héros (beam search + évaluation)
//
// Au début du tour d'un héros : calcule un plan (ai/planner/turn-planner.js), puis le joue
// action par action. Après chaque action, l'état réel est comparé à l'état prévu ; s'ils
// diffèrent (coup critique, effet aléatoire...), le reste du tour est replanifié.
// Draft : aléatoire (commun aux bots de référence).
// ============================================================

import { Bot, randomDraftAction, isAccepted, END_TURN } from '../bot.js';
import { TurnPlanner, turnSignature } from '../planner/turn-planner.js';
import { DEFAULT_WEIGHTS } from '../eval/evaluate.js';

export class PlannerBot extends Bot {
  /** @param {object} [opts] { planner: {...}, weights: {...}, plus les clés de DEFAULT_PLANNER à plat } */
  constructor(opts = {}) {
    super({ name: 'planner', ...opts });
    const flat = {};
    for (const k of ['beamWidth', 'maxDepth', 'timeBudgetMs', 'movesAttack', 'movesZone', 'movesSafe', 'movesAlly', 'movesAdvance', 'buyTop', 'buyRule']) {
      if (k in opts) flat[k] = opts[k];
    }
    this.plannerOpts = { ...flat, ...(opts.planner || {}) };
    // Poids d'évaluation passés à plat (ex. "planner:huntWeight=0.5") ou via opts.weights
    const w = {};
    for (const k of Object.keys(DEFAULT_WEIGHTS)) if (k in opts) w[k] = opts[k];
    this.weights = { ...w, ...(opts.weights || {}) };
    this.planner = new TurnPlanner({ planner: this.plannerOpts, weights: this.weights, rng: this.rng });
    this.cache = null;
    this.stats = { plans: 0, replans: 0, ms: 0 };
  }

  newGame(seed) {
    super.newGame(seed);
    this.planner.rng = this.rng;
    this.cache = null;
  }

  chooseAction(state, { timeBudgetMs } = {}) {
    if (state.phase === 'draft') return randomDraftAction(state, this.rng);
    const key = `${state.globalTurn}/${state.heroTurnIndex}`;
    const c = this.cache;
    if (c && c.key === key && c.i < c.actions.length) {
      // L'état réel correspond-il à la prévision ?
      const expected = c.i === 0 ? c.rootSig : c.sigs[c.i - 1];
      if (expected === undefined || expected === turnSignature(state)) {
        const a = c.actions[c.i++];
        if (a.type === 'END_TURN' || isAccepted(state, a)) return a;
      }
      this.stats.replans++;
    }
    const plan = this.planner.plan(state, { timeBudgetMs });
    this.stats.plans++;
    this.stats.ms += plan.ms;
    this.cache = { key, actions: plan.actions, sigs: plan.sigs, rootSig: turnSignature(state), i: 0 };
    const a = this.cache.actions[this.cache.i++];
    return a.type === 'END_TURN' || isAccepted(state, a) ? a : END_TURN;
  }
}
