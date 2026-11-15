// ============================================================
// Tests Phase 4 : MCTS PUCT (noyau, générateurs, bot)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, Rng } from '../engine/index.js';
import { MCTS, actionKey } from '../ai/mcts/mcts.js';
import { MacroGenerator, PlanGenerator } from '../ai/mcts/generators.js';
import { TurnPlanner } from '../ai/planner/turn-planner.js';
import { createBot } from '../ai/registry.js';
import { randomSetup } from '../ai/match.js';
import { randomPlayout } from './helpers.mjs';

function midGame(seed, n = 800) {
  const g = newGame({ seed, setup: randomSetup(seed) });
  randomPlayout(g, seed, { maxActions: n });
  return g;
}

for (const [name, Gen] of [['macro', MacroGenerator], ['plan', PlanGenerator]]) {
  test(`MCTS ${name} : priors normalisés, visites cohérentes, état racine intact`, () => {
    const g = midGame(3);
    const planner = new TurnPlanner({ rng: new Rng(1) });
    const m = new MCTS({ generator: new Gen(planner), evaluator: planner.evaluator, rng: new Rng(2) });
    const h0 = g.hash(), r0 = g.rng.state;
    m.search(g, { timeBudgetMs: 400, minSims: 5 });
    assert.equal(g.hash(), h0, 'la recherche ne modifie pas l\'état');
    assert.equal(g.rng.state, r0, 'ni son RNG (aucune lecture de l\'aléatoire futur)');
    const root = m.root;
    assert.ok(root.edges.length > 0);
    const psum = root.edges.reduce((s, e) => s + e.prior, 0);
    assert.ok(Math.abs(psum - 1) < 1e-6 || root.edges.length < 2, 'priors normalisés');
    const nsum = root.edges.reduce((s, e) => s + e.N, 0);
    // la 1re simulation développe la racine sans traverser d'arête
    assert.equal(nsum, root.N - 1, 'N(racine) = 1 + somme des visites des arêtes');
    for (const e of root.edges) if (e.N) assert.ok(e.W / e.N >= 0 && e.W / e.N <= 1);
    const best = m.bestEdge();
    assert.ok(g.clone().apply(best.actions[0]), 'le coup choisi est jouable');
    const an = m.analysis();
    assert.ok(an.edges.length && an.pv.length);
    assert.ok(an.edges[0].share > 0 && an.edges[0].share <= 1);
  });
}

test('MCTS : réutilisation de l\'arbre après un coup (reroot)', () => {
  const g = midGame(9);
  const planner = new TurnPlanner({ rng: new Rng(1) });
  const m = new MCTS({ generator: new MacroGenerator(planner), evaluator: planner.evaluator, rng: new Rng(3) });
  m.search(g, { timeBudgetMs: 300, minSims: 20 });
  const best = m.bestEdge();
  const childN = best.child?.N ?? 0;
  assert.ok(m.reroot(best.actions));
  assert.equal(m.root.N, childN, 'la nouvelle racine garde ses statistiques');
  assert.equal(m.reroot([{ type: 'MOVE_TO', x: -5, y: -5 }]), false, 'coup inconnu → nouvel arbre');
  assert.equal(m.root, null);
});

test('MCTS : clés d\'action distinctes pour des actions distinctes', () => {
  const a = actionKey({ type: 'CAST', spell: 's', x: 1, y: 2 });
  const b = actionKey({ type: 'CAST', spell: 's', x: 2, y: 1 });
  const c = actionKey({ type: 'CAST', spell: 's', target: 'p0_x' });
  assert.notEqual(a, b); assert.notEqual(a, c);
});

test('MCTSBot (plan et macro) : actions jouables, partie reproductible', () => {
  for (const spec of ['mcts', 'mcts:mode=macro']) {
    const g = midGame(17, 400);
    const bot = createBot(spec);
    bot.newGame(1);
    for (let i = 0; i < 6 && !g.isTerminal(); i++) {
      const a = bot.chooseAction(g, { timeBudgetMs: 80 });
      assert.ok(g.apply(a), `${spec} : action refusée ${JSON.stringify(a)}`);
    }
    const an = bot.analyze(g, { timeBudgetMs: 150 });
    assert.ok(an.edges.length > 0 && an.stats.sims > 0);
  }
});
