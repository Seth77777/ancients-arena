// ============================================================
// Patch 1.3.1 — Noyala : Invocation de Loups (coût, recharge, 3 loups max)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, HERO_TYPES, HEAL_ZONE_CELL_SET } from '../engine/index.js';

const TEAMS = [
  ['solo_7', 'roam_4', 'mage_3', 'dpt_3', 'support_1'],   // Noyala (roam_4) chez J1
  ['solo_4', 'roam_1', 'mage_7', 'dpt_6', 'support_5'],
];

function makeCurrent(g, hero) {
  g.currentHero = hero;
  g.movementLeft = 6;
  g.actionsUsed = 0;
  g.autoAttacksUsed = 0;
  g.autoAttacksAllowed = 1;
  g.spellsUsed = {};
  g.canBuy = false;
}

test('Noyala Q : 160 mana, recharge 6, 3 loups maximum', () => {
  const q = HERO_TYPES.roam_4.spells.find(s => s.id === 'noyala_q');
  assert.equal(q.manaCost, 160);
  assert.equal(q.cooldown, 6);

  const g = newGame({ seed: 131, setup: { teams: TEAMS } });
  const noyala = g.players[0].heroes.find(h => h.id === 'roam_4');
  const spell = noyala.spells.find(s => s.id === 'noyala_q');
  noyala.position = { x: 15, y: 15 };
  const cast = () => {
    makeCurrent(g, noyala);
    noyala.currentMana = noyala.maxMana = 9999;
    noyala.cooldowns = {};
    const cell = g.getSpellTargets(spell).cells[0];
    return cell ? g.castSpell(spell, cell) : false;
  };

  makeCurrent(g, noyala);
  noyala.currentMana = noyala.maxMana = 9999;
  noyala.cooldowns = {};
  const before = noyala.currentMana;
  assert.ok(cast());
  assert.equal(before - noyala.currentMana, 160, 'coût en mana');

  // on déplace chaque loup pour libérer les cases adjacentes
  const park = () => g.noyalaWolves.forEach((w, i) => { w.x = 2 + i; w.y = 15; });
  park();
  assert.ok(cast());
  park();
  assert.ok(cast());
  park();
  assert.equal(g.noyalaWolves.length, 3);
  assert.deepEqual(g.getSpellTargets(spell).cells, [], 'aucune case proposée au 4e loup');
  assert.equal(cast(), false, '4e loup refusé');
  assert.equal(g.noyalaWolves.length, 3);

  // un loup meurt : on peut en réinvoquer un
  g.noyalaWolves.pop();
  assert.ok(cast());
});

test('Gabriel R sur lui-même : invincible jusqu\'à la fin de son prochain tour', () => {
  const g = newGame({ seed: 131, setup: { teams: TEAMS } });
  const gab = g.players[1].heroes.find(h => h.id === 'support_5');
  const foe = g.players[0].heroes.find(h => h.id === 'solo_7');
  let n = 0;
  while (g.currentHero !== gab && n++ < 50) g.endHeroTurn();
  const r = gab.spells.find(s => s.id === 'gabriel_r');
  gab.currentMana = 9999;
  assert.ok(g.castSpell(r, { hero: gab }));
  g.endHeroTurn();                       // fin du tour du lancer : toujours invincible
  assert.ok(gab.invincibleTurnsLeft > 0);
  const hp = gab.currentHP;
  g._applyDamage(gab, 500, foe, 'raw');
  assert.equal(gab.currentHP, hp, 'dégâts annulés pendant le tour global suivant');
  n = 0;
  while (g.currentHero !== gab && n++ < 50) g.endHeroTurn();
  g.endHeroTurn();                       // fin de son prochain tour : l'invincibilité s'arrête
  assert.equal(gab.invincibleTurnsLeft, 0);
});

test('Hornet Q : réactivation seulement au prochain tour de Hornet', () => {
  const g = newGame({ seed: 131, setup: { teams: [['solo_7', 'roam_6', 'mage_3', 'dpt_3', 'support_1'], TEAMS[1]] } });
  const hornet = g.players[0].heroes.find(h => h.id === 'roam_6');
  const foe = g.players[1].heroes.find(h => h.id === 'dpt_6');
  const q = hornet.spells.find(s => s.id === 'hornet_q');
  let n = 0;
  while (g.currentHero !== hornet && n++ < 50) g.endHeroTurn();
  hornet.position = { x: 10, y: 15 };
  foe.position = { x: 13, y: 15 };
  foe.maxHP = foe.currentHP = 9999;
  hornet.currentMana = 9999;
  assert.ok(g.castSpell(q, { hero: foe }), '1er lancer');
  assert.equal(g.castSpell(q, { hero: foe }), false, 'pas de réactivation dans le même tour');
  g.endHeroTurn();
  n = 0;
  while (g.currentHero !== hornet && n++ < 50) g.endHeroTurn();
  hornet.currentMana = 9999;
  const hp = foe.currentHP;
  assert.ok(g.castSpell(q, { hero: foe }), 'réactivation au prochain tour');
  assert.ok(foe.currentHP < hp);
  assert.ok(hornet.cooldowns.hornet_q > 0, 'recharge après la réactivation');
});

test('cases de butin : 4 de chaque côté, en miroir au départ ; réapparition du même côté à ≥ 5 cases', () => {
  const side = s => (s.x < 15 ? 0 : 1);
  const count = g => [0, 1].map(k => g.brownSpots.filter(s => side(s) === k).length);
  for (let seed = 1; seed <= 20; seed++) {
    const g = newGame({ seed, setup: { teams: TEAMS } });
    assert.deepEqual(count(g), [4, 4], `graine ${seed}`);
    assert.ok(g.brownSpots.every(s => !HEAL_ZONE_CELL_SET.has(`${s.x},${s.y}`)), 'jamais sur une zone de soin');
    const left = g.brownSpots.filter(s => side(s) === 0);
    for (const s of left) assert.ok(g.brownSpots.some(r => r.x === 29 - s.x && r.y === s.y), 'miroir');
  }
  const g = newGame({ seed: 7, setup: { teams: TEAMS } });
  const roam = g.players[0].heroes.find(h => h.roleId === 'roam');
  for (let i = 0; i < 200; i++) {
    const idx = i % g.brownSpots.length;
    const spot = { ...g.brownSpots[idx] };
    roam.position = { ...spot };
    g._checkBrownCollection(roam);
    const moved = g.brownSpots[idx];
    assert.equal(side(moved), side(spot), 'même côté');
    assert.ok(Math.abs(moved.x - spot.x) + Math.abs(moved.y - spot.y) >= 5, 'au moins 5 cases');
    assert.deepEqual(count(g), [4, 4]);
    assert.ok(!HEAL_ZONE_CELL_SET.has(`${moved.x},${moved.y}`), 'jamais sur une zone de soin');
  }
});

test('zones (carte 1.3.1) : partage pondéré centre 1,25 / côtés 15 % de moins / soin 1 ; Supports exclus ; Sud 500 g', async () => {
  const E = await import('../engine/index.js');
  const g = newGame({ seed: 5, setup: { teams: TEAMS } });
  const H = (pi, role) => g.players[pi].heroes.find(h => h.roleId === role);
  const all = g.players.flatMap(p => p.heroes);
  all.forEach(h => { h.position = { x: 1, y: 7 + all.indexOf(h) }; });   // hors zones
  const cell = set => [...set].map(k => k.split(',').map(Number)).find(([x, y]) => !g.getHeroAt(x, y));
  const centerS = [...E.ZONE_CENTER_CELL_SET].map(k => k.split(',').map(Number)).find(([, y]) => y >= 25);
  const sideS = E.ZONES.find(z => z.id === 'S').cells.find(c => !E.ZONE_CENTER_CELL_SET.has(`${c.x},${c.y}`));
  const healS = E.HEAL_ZONES.find(h => h.zoneId === 'S' && h.playerIdx === 1).cells[0];
  const dpt0 = H(0, 'dpt'), dpt1 = H(1, 'dpt'), sup0 = H(0, 'support');
  dpt0.position = { x: centerS[0], y: centerS[1] };
  dpt1.position = { ...healS };
  sup0.position = { x: sideS.x, y: sideS.y };
  const gold = all.map(h => h.gold);
  // fin de tour de chaque héros puis fin du tour global
  const t = g.globalTurn;
  while (g.globalTurn === t) {
    const h = g.currentHero;
    if (h) h.position = h === dpt0 ? { x: centerS[0], y: centerS[1] } : h === dpt1 ? { ...healS } : h === sup0 ? { x: sideS.x, y: sideS.y } : h.position;
    g.endHeroTurn();
  }
  const got = h => h.gold - gold[all.indexOf(h)] - E.PASSIVE_GOLD;
  // 500 g partagés entre les 2 DPT seulement : 1,25 / (1,25 + 1)
  assert.equal(got(dpt0), Math.floor(500 * 1.25 / 2.25));
  assert.equal(got(dpt1), Math.floor(500 * 1 / 2.25));
  assert.equal(got(sup0), 0, 'Support : ne compte pas, ne gagne rien');
  assert.equal(E.ZONE_SIDE_WEIGHT, 1.25 * 0.85);
});

test('zones de soin (1.3.1) : 10 % des HP manquants, sans recharge, son équipe seulement, jusqu\'au tour 15', async () => {
  const E = await import('../engine/index.js');
  const g = newGame({ seed: 6, setup: { teams: TEAMS } });
  const own = E.HEAL_ZONES.find(h => h.zoneId === 'C' && h.playerIdx === 0).cells[0];
  const enemyZone = E.HEAL_ZONES.find(h => h.zoneId === 'C' && h.playerIdx === 1).cells[0];
  const hero = g.currentHero;   // héros de J1
  assert.equal(hero.playerIdx, 0);
  const endTurnAt = pos => {
    hero.maxHP = 3000; hero.currentHP = 2000; hero.hemorrhageTurns = 0; hero.position = { ...pos };
    g.currentHero = hero; g.endHeroTurn(); return hero.currentHP;
  };
  assert.equal(endTurnAt(own), 2100, '10 % de 1000');
  assert.equal(endTurnAt(own), 2100, 'sans recharge');
  assert.equal(endTurnAt(enemyZone), 2000, 'zone adverse : pas de soin');
  g.globalTurn = 16;
  assert.equal(endTurnAt(own), 2000, 'plus de soin après le tour 15');
});
