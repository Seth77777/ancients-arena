// ============================================================
// Tests Phase 3 : carte de menace, évaluation, planificateur de tour
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, MAP_SIZE, isWall } from '../engine/index.js';
import { walkDistances, ThreatModel } from '../ai/eval/threat.js';
import { Evaluator } from '../ai/eval/evaluate.js';
import { TurnPlanner, turnSignature } from '../ai/planner/turn-planner.js';
import { randomPlayout } from './helpers.mjs';

function midGame(seed, n = 1200) {
  const g = newGame({ seed });
  randomPlayout(g, seed, { maxActions: n });
  while (g.phase !== 'playing') randomPlayout(g, seed + 1, { maxActions: 10 });
  return g;
}

test('distances de marche : orthogonal 1, diagonal 2, murs infranchissables', () => {
  const d = walkDistances(3, 3, 60);
  assert.equal(d[3 * MAP_SIZE + 3], 0);
  assert.equal(d[3 * MAP_SIZE + 4], 1);
  assert.equal(d[4 * MAP_SIZE + 4], 2);
  for (let i = 0; i < MAP_SIZE * MAP_SIZE; i++) {
    const x = i % MAP_SIZE, y = (i / MAP_SIZE) | 0;
    if (isWall(x, y)) assert.equal(d[i], 0x7fff, 'un mur n\'est jamais atteint');
    else if (d[i] < 0x7fff) assert.ok(d[i] >= Math.abs(x - 3) + Math.abs(y - 3), 'jamais moins que Manhattan');
  }
});

test('carte de menace : nulle hors de portée, croît en s\'approchant des ennemis', () => {
  const g = midGame(5);
  const T = new ThreatModel();
  const h = g.currentHero;
  const enemies = g._getEnemies(h.playerIdx);
  const e = enemies[0];
  const near = T.threatAt(g, h, e.position.x, e.position.y);
  assert.ok(near > 0, 'la case d\'un ennemi est menacée');
  // case la plus éloignée de tous les ennemis
  let far = null, best = -1;
  for (let x = 1; x < MAP_SIZE - 1; x++) for (let y = 1; y < MAP_SIZE - 1; y++) {
    if (isWall(x, y)) continue;
    const dmin = Math.min(...enemies.map(q => Math.abs(q.position.x - x) + Math.abs(q.position.y - y)));
    if (dmin > best) { best = dmin; far = { x, y }; }
  }
  assert.ok(T.threatAt(g, h, far.x, far.y) <= near);
  const m = T.map(g, h);
  assert.equal(m.length, MAP_SIZE * MAP_SIZE);
  assert.ok(Math.abs(m[e.position.y * MAP_SIZE + e.position.x] - near) < 1e-6, 'map() cohérente avec threatAt()');
});

test('évaluation : un kill et des dégâts améliorent la valeur ; fin de partie = ±win', () => {
  const g = midGame(7);
  const me = g.currentPlayer();
  const ev = new Evaluator();
  const v0 = ev.evaluate(g, me);
  const c = g.clone();
  const enemy = c._getEnemies(me)[0];
  enemy.currentHP = Math.floor(enemy.currentHP / 2);
  const v1 = ev.evaluate(c, me);
  assert.ok(v1 > v0, 'ennemi blessé → mieux pour moi');
  assert.ok(ev.evaluate(c, 1 - me) < ev.evaluate(g, 1 - me), 'et pire pour lui');
  // Sans attaquant : le Bouclier primordial d'Aegis pourrait bloquer le héros actif
  c._applyDamage(enemy, enemy.currentHP + 10000, null);
  assert.ok(ev.evaluate(c, me) > v1 + 0.5, 'un kill vaut plus que des dégâts');
  const t = g.clone();
  for (const e of t._getEnemies(me)) t._applyDamage(e, 1e7, null);
  t._checkGameOver(); // (les règles l'appellent après chaque action qui inflige des dégâts)
  assert.ok(t.isTerminal());
  assert.equal(ev.evaluate(t, me), ev.w.win);
  assert.equal(ev.evaluate(t, 1 - me), -ev.w.win);
});

test('planificateur : plan non vide terminé par END_TURN, actions acceptées, profondeur bornée', () => {
  for (const seed of [11, 12, 13]) {
    const g = midGame(seed);
    const pl = new TurnPlanner({ planner: { maxDepth: 5, timeBudgetMs: 300 } });
    const plan = pl.plan(g);
    assert.equal(plan.actions.at(-1).type, 'END_TURN');
    assert.ok(plan.actions.length <= 6);
    assert.equal(plan.sigs.length, plan.actions.length - 1);
    // Les actions s'enchaînent (sur un clone au même RNG que la recherche, elles sont toutes acceptées)
    const c = g.clone();
    for (const a of plan.actions.slice(0, -1)) assert.ok(c.apply(a), `action du plan refusée : ${JSON.stringify(a)}`);
    assert.equal(g.hash(), midGame(seed).hash(), 'planifier ne modifie pas l\'état');
  }
});

test('planificateur : ne lit pas les futurs tirages aléatoires de la vraie partie', () => {
  const g = midGame(21);
  const r0 = g.rng.state;
  new TurnPlanner().plan(g);
  assert.equal(g.rng.state, r0);
});

test('planificateur : la fusion par signature écarte les états identiques (plan le plus court)', () => {
  const g = midGame(31);
  const a = g.clone(), b = g.clone();
  assert.equal(turnSignature(a), turnSignature(b));
  const moves = g.legalActions().filter(x => x.type === 'MOVE_TO');
  if (moves.length) {
    a.apply(moves[0]);
    assert.notEqual(turnSignature(a), turnSignature(b));
  }
});

test('élagage des destinations : nombre de cases borné par les paramètres', () => {
  const g = midGame(41);
  const pl = new TurnPlanner();
  const moves = g.legalActions().filter(x => x.type === 'MOVE_TO');
  const kept = pl.pruneMoves(g, g.currentHero, moves);
  const p = pl.p;
  assert.ok(kept.length <= p.movesAttack + p.movesZone + p.movesSafe + p.movesAlly + p.movesAdvance + p.movesHeal);
  assert.ok(kept.every(m => moves.includes(m)));
  if (moves.length) assert.ok(kept.length > 0);
});
