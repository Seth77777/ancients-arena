// Nova (support_7, 2026-12-07, kit fourni par l'utilisateur) : portails, Mur Astral, Éclipse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, isWall } from '../engine/index.js';

// Partie sans draft : Nova chez J1 (slot Support = index 4)
function setup(seed = 7) {
  const g = newGame({ seed, log: true, setup: {
    teams: [['solo_1', 'roam_1', 'mage_1', 'dpt_1', 'support_7'], ['solo_2', 'roam_2', 'mage_2', 'dpt_2', 'support_3']],
    runes: {},
  } });
  const nova = g.players[0].heroes[4];
  return { g, nova };
}

// Place tous les héros loin les uns des autres pour isoler les effets testés
function park(g) {
  const free = [];
  for (let y = 1; y < 29; y++) for (let x = 1; x < 29; x++) if (!isWall(x, y)) free.push({ x, y });
  let k = 0;
  g.players.forEach(p => p.heroes.forEach(h => { h.position = free[k]; k += 37; }));
}

function freeCell(g, near, dist = 1) {
  for (let d = dist; d < 30; d++) for (let dx = -d; dx <= d; dx++) for (const dy of [d - Math.abs(dx), -(d - Math.abs(dx))]) {
    const x = near.x + dx, y = near.y + dy;
    if (x > 0 && y > 0 && x < 29 && y < 29 && !isWall(x, y) && !g.getHeroAt(x, y) && !g._novaPortalAt(x, y)) return { x, y };
  }
  return null;
}

test('Nova : portails posés au départ, distincts, libres, à ≤ 10 cases du spawn', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { nova } = setup(seed);
    const { red, blue } = nova.novaPortals;
    assert.ok(!(red.x === blue.x && red.y === blue.y));
    for (const c of [red, blue]) {
      assert.ok(!isWall(c.x, c.y));
      assert.ok(Math.abs(c.x - nova.spawnPosition.x) + Math.abs(c.y - nova.spawnPosition.y) <= 10);
    }
  }
});

test('Nova : aucun portail dans une partie sans Nova', () => {
  const a = newGame({ seed: 3, setup: { teams: [['solo_1', 'roam_1', 'mage_1', 'dpt_1', 'support_3'], ['solo_2', 'roam_2', 'mage_2', 'dpt_2', 'support_1']], runes: {} } });
  assert.equal(a.players.flatMap(p => p.heroes).filter(h => h.novaPortals).length, 0);
});

test('Nova (1.6.3) : le portail bleu mène au rouge, le rouge ne mène nulle part', () => {
  const { g, nova } = setup();
  park(g);
  const hero = g.currentHero;
  const P = nova.novaPortals;
  hero.position = freeCell(g, P.blue);
  g.movementLeft = 20;
  assert.ok(g.moveHero(P.blue.x, P.blue.y));
  assert.deepEqual(hero.position, P.red);
  hero.position = freeCell(g, P.red);
  g.movementLeft = 20;
  assert.ok(g.moveHero(P.red.x, P.red.y));
  assert.deepEqual(hero.position, P.red, 'pas de passage rouge → bleu');
});

test('Nova : portail rouge = dégâts aux ennemis / soin aux alliés, bleu = −2 / +2 PM au début du tour', () => {
  const { g, nova } = setup();
  park(g);
  nova.ap = 100;                       // 80 + 0,6 × 100 = 140
  const enemy = g.players[1].heroes[0];
  const ally = g.players[0].heroes[0];
  // Ennemi à côté des deux portails
  nova.novaPortals = { red: { x: 10, y: 10 }, blue: { x: 10, y: 12 } };
  for (const h of [enemy, ally]) for (const o of g.players.flatMap(p => p.heroes)) if (o !== h && o.position && Math.abs(o.position.x - 10) + Math.abs(o.position.y - 11) <= 8) o.position = { x: 1 + o.slotIdx * 2 + o.playerIdx, y: 27 };
  enemy.position = freeCell(g, { x: 10, y: 11 }, 0) || { x: 10, y: 11 };
  const hp0 = enemy.currentHP;
  g.currentHero = enemy; g.movementLeft = enemy.pm;
  g._novaPortalTurnStart(enemy);
  assert.equal(enemy.currentHP, hp0 - g._reduceDmg(140, 'magical', enemy));   // RM de base 10 (1.6.0)
  assert.equal(g.movementLeft, enemy.pm - 2);
  enemy.position = { x: 2, y: 27 };
  ally.position = freeCell(g, { x: 10, y: 11 }, 0);
  ally.currentHP = ally.maxHP - 500;
  g.currentHero = ally; g.movementLeft = ally.pm;
  g._novaPortalTurnStart(ally);
  assert.equal(ally.currentHP, ally.maxHP - 360);
  assert.equal(g.movementLeft, ally.pm + 2);
});

test('Nova : les portails échangent leurs couleurs tous les 2 tours globaux', () => {
  const { g, nova } = setup();
  const { red, blue } = nova.novaPortals;
  const colorsAt = t => { while (g.globalTurn < t && g.phase === 'playing') g.apply({ type: 'END_TURN' }); return nova.novaPortals; };
  assert.deepEqual(colorsAt(2).red, red);
  assert.deepEqual(colorsAt(3).red, blue);
  assert.deepEqual(colorsAt(4).red, blue);
  assert.deepEqual(colorsAt(5).red, red);
});

test('Nova Q : déplace le bleu les tours impairs, le rouge les tours pairs', () => {
  const { g, nova } = setup();
  while (g.currentHero !== nova) g.apply({ type: 'END_TURN' });
  assert.equal(g.globalTurn, 1);
  const c = freeCell(g, nova.position, 4);
  const before = { ...nova.novaPortals };
  assert.ok(g.apply({ type: 'CAST', spell: 'nova_q', x: c.x, y: c.y }));
  assert.deepEqual(nova.novaPortals.blue, c);
  assert.deepEqual(nova.novaPortals.red, before.red);
  assert.equal(g.novaQColor(), 'blue');
});

test('Nova W : mur de 3 cases infranchissable et opaque pour les ennemis, pas pour les alliés', () => {
  const { g, nova } = setup();
  while (g.currentHero !== nova) g.apply({ type: 'END_TURN' });
  park(g);
  nova.position = { x: 5, y: 15 };
  // cherche une direction où les 3 cases du mur sont libres
  let cast = null;
  for (const d of [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }]) {
    const t = { x: nova.position.x + d.dx * 2, y: nova.position.y + d.dy * 2 };
    if (g._novaWallCells(nova, t.x, t.y, 3).length === 3) { cast = t; break; }
  }
  assert.ok(cast, 'direction libre');
  assert.ok(g.apply({ type: 'CAST', spell: 'nova_w', x: cast.x, y: cast.y }));
  const cells = nova.novaWalls[0].cells;
  assert.equal(cells.length, 3);
  const c = cells[1];
  assert.equal(g._novaWallBlocks(c.x, c.y, 1), true);
  assert.equal(g._novaWallBlocks(c.x, c.y, 0), false);
  // ligne de vue : un ennemi derrière le mur ne voit pas à travers, un allié si
  const dir = { x: Math.sign(cast.x - nova.position.x), y: Math.sign(cast.y - nova.position.y) };
  const front = { x: c.x - dir.x, y: c.y - dir.y }, back = { x: c.x + dir.x, y: c.y + dir.y };
  const enemy = g.players[1].heroes[1], ally = g.players[0].heroes[1];
  if (!isWall(front.x, front.y) && !isWall(back.x, back.y)) {
    for (const o of g.players.flatMap(p => p.heroes)) if (o.position && ((o.position.x === front.x && o.position.y === front.y) || (o.position.x === back.x && o.position.y === back.y))) o.position = { x: 1, y: 1 + o.slotIdx + 5 * o.playerIdx };
    enemy.position = back;
    assert.equal(g._hasLineOfSight(back, front), false);
    enemy.position = { x: 1, y: 27 };
    ally.position = back;
    assert.equal(g._hasLineOfSight(back, front), true);
  }
  // un ennemi ne peut pas s'arrêter sur le mur
  g.currentHero = enemy; enemy.position = freeCell(g, c); g.movementLeft = 10;
  assert.equal(g.getReachableCells().some(r => cells.some(w => w.x === r.x && w.y === r.y)), false);
});

test('Nova R : désactive le soin de la lane (plus l\'or depuis 1.6.3), +30 % de dégâts magiques aux ennemis dedans', () => {
  const { g, nova } = setup();
  while (g.currentHero !== nova) g.apply({ type: 'END_TURN' });
  const acts = g.legalActions().filter(a => a.type === 'CAST' && a.spell === 'nova_r');
  assert.equal(acts.length, 3);   // une action par lane
  const cell = g._novaLaneCells('C')[0];
  assert.ok(g.apply({ type: 'CAST', spell: 'nova_r', x: cell.x, y: cell.y }));
  assert.deepEqual(nova.novaUlt, { zoneId: 'C', turnsLeft: 3 });
  assert.equal(g._novaLaneDisabled('C'), true);
  const enemy = g.players[1].heroes[0];
  const inLane = g._novaLaneCells('C').find(c => !g.getHeroAt(c.x, c.y));
  enemy.position = inLane;
  assert.equal(g._novaMagicAmp(enemy), true);
  const hp0 = enemy.currentHP;
  g._applyDamage(enemy, 100, nova, 'magical');
  assert.equal(hp0 - enemy.currentHP, 130);
  // les alliés de Nova ne sont pas amplifiés
  assert.equal(g._novaMagicAmp(g.players[0].heroes[0]), false);
});

test('Nova R : un héros (support, sans or de zone) qui finit son tour dans la lane ne reçoit pas de soin', () => {
  const { g, nova } = setup();
  while (g.currentHero !== nova) g.apply({ type: 'END_TURN' });
  const cell = g._novaLaneCells('N')[0];
  assert.ok(g.apply({ type: 'CAST', spell: 'nova_r', x: cell.x, y: cell.y }));
  g.apply({ type: 'END_TURN' });
  const hero = g.currentHero;            // ennemi (J2), joue juste après Nova
  const heal = g._novaLaneCells('N').find(c => g._novaLaneAt(c) === 'N' && !g.getHeroAt(c.x, c.y)
    && c.x >= 15 === (hero.playerIdx === 1) && !g._novaPortalAt(c.x, c.y));
  hero.position = heal;
  hero.currentHP = hero.maxHP - 600;
  hero.currentMana = 0;
  const n0 = g.log.length;
  g.apply({ type: 'END_TURN' });   // fin du tour global juste après (régénération normale gardée)
  const lines = g.log.slice(n0).map(l => l.text ?? l).filter(t => t.startsWith(hero.name));
  assert.ok(!lines.some(t => /Zone de soin|\(Zone /.test(t)), lines.join('\n'));
  assert.equal(hero.currentHP, hero.maxHP - 600 + hero.hpRegen);
});
