// ============================================================
// MCTSBot — recherche MCTS PUCT au-dessus du planificateur
//
// mode 'plan'  (granularité B) : une décision = un plan de tour choisi par la recherche
//              (alterne mon tour / réponse adverse), puis joué action par action comme le
//              PlannerBot (replanifie si l'aléatoire fait diverger l'état).
// mode 'macro' (granularité A) : une décision = une macro-action ; l'arbre est réutilisé
//              entre les décisions (reroot sur les actions jouées depuis).
// Draft : aléatoire (comme les bots de référence) — voir CLAUDE.md.
// ============================================================

import { Bot, randomDraftAction, isAccepted, END_TURN } from '../bot.js';
import { TurnPlanner, turnSignature } from '../planner/turn-planner.js';
import { DEFAULT_WEIGHTS } from '../eval/evaluate.js';
import { MCTS } from '../mcts/mcts.js';
import { MacroGenerator, PlanGenerator } from '../mcts/generators.js';

const MCTS_KEYS = ['cPuct', 'valueScale', 'widenC', 'widenAlpha', 'transpositions', 'determinizations'];
const GEN_KEYS = ['k', 'planBudgetMs', 'priorTemp', 'maxEdges', 'rootShare', 'rolloutBudgetMs', 'rolloutTurns'];

export class MCTSBot extends Bot {
  constructor(opts = {}) {
    super({ name: 'mcts', ...opts });
    this.mode = opts.mode || 'plan';
    this.defaultBudget = opts.timeBudgetMs ?? 1000;
    const w = {};
    for (const k of Object.keys(DEFAULT_WEIGHTS)) if (k in opts) w[k] = opts[k];
    this.planner = new TurnPlanner({ weights: w, rng: this.rng, planner: opts.planner || {} });
    const g = {};
    for (const k of GEN_KEYS) if (k in opts) g[k] = opts[k];
    this.generator = this.mode === 'macro' ? new MacroGenerator(this.planner, g) : new PlanGenerator(this.planner, g);
    // Nombres aléatoires communs : 2 graines par recherche (meilleur réglage mesuré, Phase 4)
    const m = { determinizations: 2 };
    for (const k of MCTS_KEYS) if (k in opts) m[k] = opts[k];
    this.mcts = new MCTS({ generator: this.generator, evaluator: this.planner.evaluator, rng: this.rng, ...m });
    this.cache = null;
    this.lastLogLen = 0;
    this.searchStats = [];
  }

  newGame(seed) {
    super.newGame(seed);
    this.planner.rng = this.rng;
    this.mcts.rng = this.rng;
    this.mcts.root = null;
    this.cache = null;
    this.lastLogLen = 0;
  }

  chooseAction(state, { timeBudgetMs } = {}) {
    if (state.phase === 'draft') return randomDraftAction(state, this.rng);
    const budget = timeBudgetMs ?? this.defaultBudget;
    return this.mode === 'macro' ? this.chooseMacro(state, budget) : this.choosePlan(state, budget);
  }

  /** Granularité B : choisit un plan de tour par MCTS, puis l'exécute. */
  choosePlan(state, budget) {
    const key = `${state.globalTurn}/${state.heroTurnIndex}`;
    const c = this.cache;
    if (c && c.key === key && c.i < c.actions.length && turnSignature(state) === c.sig) {
      const a = c.actions[c.i++];
      if (a.type === 'END_TURN' || isAccepted(state, a)) { c.sig = this.predictSig(state, a); return a; }
    }
    this.mcts.root = null; // l'adversaire a joué un tour réel : nouvel arbre
    this.mcts.search(state, { timeBudgetMs: budget });
    this.searchStats.push(this.mcts.stats);
    const e = this.mcts.bestEdge();
    const actions = e ? e.actions : [END_TURN];
    this.cache = { key, actions, i: 0, sig: turnSignature(state) };
    const a = actions[this.cache.i++];
    if (a.type !== 'END_TURN' && !isAccepted(state, a)) return END_TURN;
    this.cache.sig = this.predictSig(state, a);
    return a;
  }

  // Signature attendue après avoir joué `a` (si l'aléatoire fait diverger, on recherche à nouveau)
  predictSig(state, a) {
    const c = state.clone();
    c.apply(a, { trusted: true });
    return turnSignature(c);
  }

  /** Granularité A : une macro-action par décision, arbre réutilisé entre les décisions. */
  chooseMacro(state, budget) {
    const log = state.actionLog || [];
    if (this.mcts.root && log.length >= this.lastLogLen) this.mcts.reroot(log.slice(this.lastLogLen));
    else this.mcts.root = null;
    this.mcts.search(state, { timeBudgetMs: budget });
    this.searchStats.push(this.mcts.stats);
    const e = this.mcts.bestEdge();
    this.lastLogLen = log.length;
    const a = e ? e.actions[0] : END_TURN;
    return a.type === 'END_TURN' || isAccepted(state, a) ? a : END_TURN;
  }

  /** Analyse détaillée d'une position (Labo IA) : relance une recherche dédiée. */
  analyze(state, { timeBudgetMs = 1000 } = {}) {
    this.mcts.root = null;
    this.mcts.search(state, { timeBudgetMs });
    return { ...this.mcts.analysis(), stats: this.mcts.stats, mode: this.mode };
  }
}
