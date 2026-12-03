// ============================================================
// Patch 1.4 — lanes, creeps, tours, zones de soin, économie
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame, isWall, PASSIVE_GOLD, ZONES, HEAL_ZONE_SETS, CREEP_ROUTES, CREEP_TYPES, WAVE_ORDER,
  TOWER, towerDamage, creepWaveMult, TOWER_CELLS,
} from '../engine/index.js';

const TEAMS = [
  ['solo_7', 'roam_6', 'mage_3', 'dpt_3', 'support_1'],
  ['solo_4', 'roam_1', 'mage_7', 'dpt_6', 'support_5'],
];

function setup({ runes = {}, creeps = true } = {}) {
  const g = newGame({ seed: 14, setup: { teams: TEAMS, runes } });
  if (!creeps) {
    g.creeps = [];
    g.creepQueue = [{ top: [], mid: [], bot: [] }, { top: [], mid: [], bot: [] }];
  }
  const H = id => g.players.flatMap(p => p.heroes).find(h => h.id === id);
  return { g, H };
}
function makeCurrent(g, hero, pm = 6) {
  g.currentHero = hero;
  g.movementLeft = pm;
  g.actionsUsed = 0;
  g.autoAttacksUsed = 0;
  g.autoAttacksAllowed = 1;
  g.spellsUsed = {};
  g.canBuy = false;
}
const tank = h => { h.maxHP = h.currentHP = 99999; h.shield = 0; h.armor = 0; h.mr = 0; };
const endGlobal = g => { const t = g.globalTurn; while (g.globalTurn === t && g.phase === 'playing') g.endHeroTurn(); };

test('carte 1.4 : routes des creeps libres, à 2 cases des murs, symétriques ; plus de zones à gold', () => {
  assert.equal(ZONES.length, 0);
  assert.equal(PASSIVE_GOLD, 150);
  const towerCell = (x, y) => TOWER_CELLS.some(cs => cs.some(c => c.x === x && c.y === y));
  for (const pi of [0, 1]) for (const lane of ['top', 'mid', 'bot']) {
    const r = CREEP_ROUTES[pi][lane];
    const rot = CREEP_ROUTES[1 - pi][lane === 'top' ? 'bot' : lane === 'bot' ? 'top' : 'mid'];
    r.forEach((c, i) => {
      assert.ok(!isWall(c.x, c.y), `${lane} J${pi + 1} : (${c.x},${c.y}) sur un mur`);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
        assert.ok(!isWall(c.x + dx, c.y + dy) || towerCell(c.x + dx, c.y + dy), `${lane} J${pi + 1} : (${c.x},${c.y}) collé à un mur`);
      assert.deepEqual(rot[i], { x: 29 - c.x, y: 29 - c.y }, 'symétrie par rotation');
    });
  }
  // 3 tours par équipe (une par lane), chacune avec sa zone de soin 6×6 (32 cases + la tour), disjointes
  assert.equal(TOWER_CELLS.length, 6);
  assert.ok(HEAL_ZONE_SETS.every(s => s.size === 32));
  const all = HEAL_ZONE_SETS.flatMap(s => [...s]);
  assert.equal(new Set(all).size, all.length, 'zones disjointes');
  for (const k of all) assert.ok(!isWall(...k.split(',').map(Number)), `zone de soin sur un mur : ${k}`);
});

test('vagues : tours 1, 5, 9… ; 3 cac, 2 mages, 1 canon par lane ; file avec une case d\'écart ; ×(vague) plafonné à ×9', () => {
  const { g } = setup();
  assert.deepEqual(WAVE_ORDER, ['melee', 'melee', 'melee', 'mage', 'mage', 'canon']);
  assert.deepEqual([CREEP_TYPES.melee.hp, CREEP_TYPES.mage.hp, CREEP_TYPES.canon.hp], [50, 30, 100]);
  // Tour 1 : les premiers creeps sont sortis, le reste attend
  assert.ok(g.creeps.length > 0);
  const total = () => g.creeps.length + g.creepQueue.flatMap(q => Object.values(q)).flat().length;
  assert.equal(total(), 36);
  endGlobal(g);
  // Fin du tour 1 : la file se forme dans l'ordre de la vague, avec exactement une case d'écart
  for (const pi of [0, 1]) for (const lane of ['top', 'mid', 'bot']) {
    const file = g.creeps.filter(c => c.playerIdx === pi && c.lane === lane).sort((a, b) => b.routeIdx - a.routeIdx);
    assert.deepEqual(file.map(c => c.creepType), WAVE_ORDER.slice(0, file.length), `${lane} J${pi + 1}`);
    assert.ok(file.length >= 4);
    for (let i = 1; i < file.length; i++) assert.equal(file[i - 1].routeIdx - file[i].routeIdx, 2, 'une case d\'écart');
  }
  // Plus tard, même quand les têtes de file se battent : jamais deux creeps d'une file collés
  for (let i = 0; i < 2; i++) endGlobal(g);
  for (const pi of [0, 1]) for (const lane of ['top', 'mid', 'bot']) {
    const file = g.creeps.filter(c => c.playerIdx === pi && c.lane === lane && c.wave === 1).sort((a, b) => b.routeIdx - a.routeIdx);
    for (let i = 1; i < file.length; i++) assert.ok(file[i - 1].routeIdx - file[i].routeIdx >= 2, 'au moins une case d\'écart');
  }
  endGlobal(g); // → tour 5 : vague 2
  const w2 = g.creeps.find(c => c.wave === 2 && c.creepType === 'canon') || null;
  const q2 = g.creepQueue[0].mid.find(q => q.wave === 2);
  assert.ok(w2 || q2, 'vague 2 lancée au tour 5');
  assert.equal(creepWaveMult(1), 1);
  assert.equal(creepWaveMult(2), 2);
  assert.equal(creepWaveMult(9), 9);
  assert.equal(creepWaveMult(20), 9, '+800 % au maximum');
  const c = g._spawnCreep(0, 'mid', 'canon', 3);
  assert.equal(c.maxHP, 300);
  assert.equal(c.ad, CREEP_TYPES.canon.dmg * 3);
});

test('creeps : avancent de 3 cases, s\'arrêtent pour attaquer à portée, ne traversent pas les héros', () => {
  const { g } = setup({ creeps: false });
  const c = g._spawnCreep(0, 'mid', 'melee', 1);
  g._creepPhase();
  assert.equal(c.routeIdx, 3, '3 cases');
  // héros ennemi juste devant (portée 1) : le creep l'attaque au lieu d'avancer
  const foe = g.players[1].heroes[0];
  tank(foe);
  const r = CREEP_ROUTES[0].mid;
  foe.position = { ...r[4] };
  g._creepPhase();
  assert.equal(c.routeIdx, 3, 'pas d\'avancée en attaquant');
  assert.equal(99999 - foe.currentHP, CREEP_TYPES.melee.dmg);
});

test('or : dernier coup d\'un héros seulement ; Roam ½ jusqu\'au tour 10 ; pas de runes sur les creeps', () => {
  const { g, H } = setup({ creeps: false, runes: { dpt_3: 'collecteur_dames' } });
  const dpt = H('dpt_3'), roam = H('roam_6');
  const kill = (hero, type) => {
    const c = g._spawnCreep(1, 'mid', type, 1);
    const gold = hero.gold;
    g._applyDamage(c, 99999, hero, 'raw');
    assert.equal(c.isAlive, false);
    return hero.gold - gold;
  };
  assert.equal(kill(dpt, 'melee'), 100);
  assert.equal(kill(dpt, 'mage'), 80);
  assert.equal(kill(dpt, 'canon'), 200);
  g.globalTurn = 10;
  assert.equal(kill(roam, 'canon'), 100, 'Roam : moitié jusqu\'au tour 10');
  g.globalTurn = 11;
  assert.equal(kill(roam, 'canon'), 200);
  // tué par un creep : personne ne gagne d'or
  const c = g._spawnCreep(1, 'mid', 'melee', 1);
  const other = g._spawnCreep(0, 'mid', 'melee', 1);
  const before = g.teamGoldEarned.slice();
  g._applyDamage(c, 99999, other, 'raw');
  assert.deepEqual(g.teamGoldEarned, before);
  // Collecteur d'Âme (+20 % sous 40 % HP) ne s'applique pas à un creep
  const big = g._spawnCreep(1, 'mid', 'canon', 9);
  big.currentHP = 100;
  g._applyDamage(big, 50, dpt, 'raw');
  assert.equal(big.currentHP, 50);
});

test('tour : attaques de base seulement, jamais de sort ; zone de soin 8 % sans recharge ; détruite → plus de zone', () => {
  const { g, H } = setup({ creeps: false });
  assert.equal(g.towers.length, 6);
  assert.deepEqual(g.towers.map(t => t.name), ['Tour du haut J1', 'Tour du milieu J1', 'Tour du bas J1', 'Tour du haut J2', 'Tour du milieu J2', 'Tour du bas J2']);
  const tower = g.towers.find(t => t.playerIdx === 1 && t.lane === 'mid');
  assert.equal(tower.maxHP, TOWER.hp);
  const solo = H('solo_7');   // Maahes, J1, corps à corps
  solo.position = { x: 24, y: 14 };     // collé à la tour de J2 (dans sa zone)
  tank(solo);
  makeCurrent(g, solo);
  assert.ok(!g._getEnemies(0).includes(tower) && !g.getHeroAt(25, 14), 'la tour n\'est pas une cible de sort');
  assert.ok(g.getAttackTargets().includes(tower));
  assert.equal(g.castSpell(solo.spells[0], { hero: tower }), false, 'sort refusé sur la tour');
  assert.ok(g.autoAttack(tower), 'attaque de base acceptée');
  assert.ok(tower.currentHP < TOWER.hp);

  // Zone de soin : 8 % des HP manquants en fin de tour, à chaque tour
  const ally = H('solo_4');   // héros de J2 dans sa propre zone
  ally.maxHP = 3000; ally.currentHP = 2000; ally.hemorrhageTurns = 0;
  ally.position = { x: 27, y: 17 };
  makeCurrent(g, ally);
  g.endHeroTurn();
  assert.equal(ally.currentHP, 2080);
  makeCurrent(g, ally);
  ally.currentHP = 2000;
  g.endHeroTurn();
  assert.equal(ally.currentHP, 2080, 'pas de recharge');

  // Tour détruite : plus de soin
  tower.currentHP = 1;
  makeCurrent(g, solo);
  assert.ok(g.autoAttack(tower));
  assert.equal(tower.isAlive, false);
  ally.currentHP = 2000;
  makeCurrent(g, ally);
  g.endHeroTurn();
  assert.equal(ally.currentHP, 2000);
  // ... mais les zones des deux autres lanes soignent toujours
  ally.position = { x: 27, y: 7 };
  makeCurrent(g, ally);
  g.endHeroTurn();
  assert.equal(ally.currentHP, 2080, 'zone du haut toujours active');
  // un héros n'est pas soigné dans une zone adverse
  solo.maxHP = 3000; solo.currentHP = 2000; solo.hemorrhageTurns = 0;
  solo.position = { x: 27, y: 25 };
  makeCurrent(g, solo);
  g.endHeroTurn();
  assert.ok(solo.currentHP <= 2000);
});

test('tour : tir à l\'entrée s\'il n\'y a pas de creep ennemi ; aggro en attaquant un héros dans la zone', () => {
  const { g, H } = setup({ creeps: false });
  const hero = H('dpt_3'), foe = H('mage_7');   // Faëna (J1), Velna (J2)
  tank(hero);
  const dmg = g._reduceDmg(towerDamage(g.globalTurn), 'physical', hero);
  // Entrée sans creep allié de Faëna dans la zone : tir
  hero.position = { x: 22, y: 13 };
  makeCurrent(g, hero);
  assert.ok(g.moveHero(23, 13));
  assert.equal(99999 - hero.currentHP, dmg, 'tir à l\'entrée');
  // Ressortir puis rentrer avec un creep de J1 dans la zone : pas de tir
  makeCurrent(g, hero);
  assert.ok(g.moveHero(22, 13));
  const c = g._spawnCreep(0, 'mid', 'melee', 1);
  c.position = { x: 24, y: 17 };
  tank(hero);
  makeCurrent(g, hero);
  assert.ok(g.moveHero(23, 13));
  assert.equal(hero.currentHP, 99999, 'le creep est prioritaire');
  // Attaquer Velna (dans la zone) depuis la zone : aggro → tir immédiat
  tank(foe);
  foe.position = { x: 23, y: 12 };
  hero.po = 1;
  makeCurrent(g, hero);
  assert.ok(g.autoAttack(foe));
  const midTower = g.towers.find(t => t.playerIdx === 1 && t.lane === 'mid');
  assert.equal(hero._towerAggro, midTower.instanceId, 'aggro de la tour du milieu');
  assert.equal(99999 - hero.currentHP, dmg, 'tir immédiat sur l\'agresseur');
  // Fin de tour global : la tour tire sur le creep ET sur l'agresseur
  const hp = hero.currentHP;
  g.heroTurnIndex = 9; g.currentHero = null;
  g._advance();
  assert.ok(hero.currentHP < hp, 'aggro : tir en fin de tour');
});

test('sérialisation et clone : creeps et tours conservés', () => {
  const { g } = setup();
  endGlobal(g);
  const g2 = newGame({ seed: 1, setup: { teams: TEAMS } });
  g2.applySerializedState(g.serialize());
  assert.equal(g2.creeps.length, g.creeps.length);
  assert.deepEqual(g2.creeps.map(c => c.position), g.creeps.map(c => c.position));
  assert.equal(g2.towers[1].currentHP, g.towers[1].currentHP);
  const cl = g.clone();
  assert.equal(cl.hash(), g.hash());
  cl.creeps[0].currentHP -= 1;
  assert.notEqual(cl.hash(), g.hash(), 'les HP des creeps comptent dans le hash');
});
