// Patch Alpha 1.6.3 (2026-12-10, liste fournie par l'utilisateur) : Murs Astraux de Nova respectés
// par les dashs / déplacements forcés, Shallah +1 PM une fois par glyphe et par tour, annulation
// des achats du tour (Ctrl+Z).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, isWall, EQUIPMENT } from '../engine/index.js';
import { cloneGameState } from '../engine/clone.js';

// Nova chez J0 (support_7), Fenino chez J1 (support_6), Shallah chez J0 (mage_3)
const TEAMS = [['solo_1', 'roam_1', 'mage_3', 'dpt_1', 'support_7'], ['solo_2', 'roam_2', 'mage_2', 'dpt_2', 'support_6']];

function setup(seed = 163) {
  const g = newGame({ seed, log: true, setup: { teams: TEAMS, runes: {} } });
  const all = g.players.flatMap(p => p.heroes);
  // Tous les héros rangés sur les bords pour isoler les effets testés
  const parks = [];
  for (let y = 0; y < 30 && parks.length < 10; y++) for (let x = 0; x < 30 && parks.length < 10; x++)
    if (!isWall(x, y) && (y < 2 || y > 27)) parks.push({ x, y });
  all.forEach((h, i) => { h.position = parks[i]; });
  const nova = all.find(h => h.id === 'support_7');
  nova.novaPortals = { red: { x: 0, y: 29 }, blue: { x: 29, y: 0 } };   // hors du chemin
  return { g, all, nova };
}

function makeCurrent(g, hero) {
  g.currentHero = hero;
  g.movementLeft = hero.pm; g.actionsUsed = 0; g.autoAttacksUsed = 0; g.autoAttacksAllowed = 1;
  g.spellsUsed = {}; g.canBuy = true;
  g._buyUndo = [];
  hero.currentMana = 9999; hero.cooldowns = {};
}

// Case libre (ni mur ni héros) dont les 4 voisines sont libres aussi
function openCell(g) {
  for (let y = 5; y < 25; y++) for (let x = 5; x < 25; x++) {
    const ok = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => !isWall(x + dx, y + dy) && !g.getHeroAt(x + dx, y + dy));
    if (ok) return { x, y };
  }
  return null;
}

// Objet de base bon marché, sans restriction de rôle, ni starter ni bottes
const cheap = id => { const e = EQUIPMENT[id]; return !e.recipe?.length && !e.isStarter && !e.isBoots && !e.roleRestriction && e.totalCost <= 1500; };

const key = c => `${c.x},${c.y}`;

test('1.6.3 : Fenino W n\'atterrit jamais sur un Mur Astral ennemi', () => {
  const { g, all, nova } = setup();
  const fenino = all.find(h => h.id === 'support_6');
  const target = all.find(h => h.playerIdx === 0 && h !== nova);
  const c = openCell(g);
  target.position = c;
  // Mur Astral sur 3 des 4 voisines de la cible, côté Fenino compris
  const walled = [{ x: c.x - 1, y: c.y }, { x: c.x, y: c.y - 1 }, { x: c.x, y: c.y + 1 }];
  nova.novaWalls = [{ cells: walled, turnsLeft: 2 }];
  fenino.position = { x: c.x - 3, y: c.y };
  if (isWall(fenino.position.x, fenino.position.y) || g.getHeroAt(fenino.position.x, fenino.position.y)) fenino.position = { x: c.x - 2, y: c.y - 1 };
  makeCurrent(g, fenino);
  const adj = g._getAdjacentFreeCells(target.position, fenino).map(key);
  assert.deepEqual(adj, [key({ x: c.x + 1, y: c.y })], 'seule la case hors mur est proposée');
  assert.ok(g.castSpell(fenino.spells.find(s => s.id === 'fenino_w'), { hero: target }));
  assert.deepEqual(fenino.position, { x: c.x + 1, y: c.y });
  // Le mur ne gêne pas les alliés de Nova
  assert.equal(g._getAdjacentFreeCells(target.position, all.find(h => h.playerIdx === 0 && h !== target && h !== nova)).length >= 3, true);
});

test('1.6.3 : un ennemi poussé/tiré ne finit pas sur un Mur Astral', () => {
  const { g, all, nova } = setup();
  const enemy = all.find(h => h.playerIdx === 1);
  const c = openCell(g);
  enemy.position = c;
  nova.novaWalls = [{ cells: [{ x: c.x + 1, y: c.y }], turnsLeft: 2 }];
  assert.equal(g._wallFor(c.x + 1, c.y, enemy), true);
  assert.equal(g._wallFor(c.x + 1, c.y, nova), false, 'pas un mur pour l\'équipe de Nova');
  assert.equal(g._wallFor(-1, 0, null), true, 'hors carte');
});

test('1.6.3 : Shallah ne gagne +1 PM qu\'une fois par glyphe et par tour', () => {
  const { g, all } = setup();
  const shallah = all.find(h => h.id === 'mage_3');
  const c = openCell(g);
  shallah.position = { x: c.x - 1, y: c.y };
  makeCurrent(g, shallah);
  g.movementLeft = 4;
  g.glyphs = [{ type: 'pain', centerX: c.x, centerY: c.y, cells: [c, { x: c.x + 1, y: c.y }, { x: c.x, y: c.y - 1 }, { x: c.x, y: c.y + 1 }],
    turnsLeft: 3, playerIdx: shallah.playerIdx, ownerHero: shallah, baseDamage: 0, apRatio: 0, damageType: 'magical' }];
  assert.ok(g.moveHero(c.x, c.y));
  assert.equal(g.movementLeft, 4, '1 PM dépensé, 1 PM rendu');
  assert.ok(g.moveHero(c.x + 1, c.y));
  assert.equal(g.movementLeft, 3, 'second pas dans la même glyphe : pas de PM rendu');
  // Tour suivant : de nouveau +1 PM
  g.globalTurn++;
  g.movementLeft = 4;
  assert.ok(g.moveHero(c.x, c.y));
  assert.equal(g.movementLeft, 4);
});

test('1.6.3 : annuler un achat rend l\'or, l\'objet et les stats, dans l\'ordre inverse', () => {
  const { g, all } = setup();
  const hero = all.find(h => h.id === 'dpt_2');
  makeCurrent(g, hero);
  hero.gold = 5000;
  const before = JSON.parse(JSON.stringify({ ...hero, position: null }));
  const items = Object.keys(EQUIPMENT).filter(id => cheap(id));
  let bought = [];
  for (const id of items) { if (bought.length === 2) break; if (g.buyItem(id)) bought.push(id); }
  assert.equal(bought.length, 2, 'deux achats faits');
  assert.equal(g.canUndoBuy(), true);
  assert.ok(g.apply({ type: 'UNDO_BUY' }));
  assert.deepEqual(hero.items, before.items.concat([bought[0]]));
  assert.ok(g.undoBuy());
  assert.equal(g.canUndoBuy(), false);
  assert.equal(g.undoBuy(), false);
  const after = JSON.parse(JSON.stringify({ ...hero, position: null }));
  if (after.enchanteurAA === 0 && !('enchanteurAA' in before)) delete after.enchanteurAA;   // posé à 0 par le recalcul d'aura
  assert.deepEqual(after, before, 'héros identique à avant les achats');
});

test('1.6.3 : impossible d\'annuler un achat après une action', () => {
  const { g, all } = setup();
  const hero = all.find(h => h.id === 'dpt_2');
  const c = openCell(g);
  hero.position = c;
  makeCurrent(g, hero);
  hero.gold = 5000;
  const id = Object.keys(EQUIPMENT).find(i => cheap(i) && g.buyItem(i));
  assert.ok(id);
  assert.equal(g.canUndoBuy(), true);
  assert.ok(g.moveHero(c.x + 1, c.y));
  assert.equal(g.canUndoBuy(), false, 'déplacement après l\'achat');
  assert.equal(g.undoBuy(), false);
  assert.ok(hero.items.includes(id));
});

test('1.6.3 : l\'annulation d\'achat d\'un clone ne touche pas l\'original (pas d\'alias de héros)', () => {
  const { g, all } = setup();
  const hero = all.find(h => h.id === 'dpt_2');
  makeCurrent(g, hero);
  hero.gold = 5000;
  const id = Object.keys(EQUIPMENT).find(i => cheap(i) && g.buyItem(i));
  const c = cloneGameState(g);
  const cHero = c.players[1].heroes.find(h => h.id === 'dpt_2');
  assert.ok(c.undoBuy());
  assert.equal(cHero.items.includes(id), false, 'annulé dans le clone');
  assert.ok(hero.items.includes(id), 'original intact');
  assert.ok(g.undoBuy());
  assert.equal(hero.items.includes(id), false);
});

test('1.6.3 : canUndoBuy est transmis au guest', () => {
  const { g, all } = setup();
  const hero = all.find(h => h.id === 'dpt_2');
  makeCurrent(g, hero);
  hero.gold = 5000;
  Object.keys(EQUIPMENT).find(i => cheap(i) && g.buyItem(i));
  const s = JSON.parse(g.serialize());
  assert.equal(s.canUndoBuy, true);
});

test('1.6.3 : équilibrage (Sinys, Layia, Egnamita, Shallah, Nova)', async () => {
  const { HERO_TYPES } = await import('../engine/index.js');
  const sp = (h, id) => HERO_TYPES[h].spells.find(s => s.id === id);
  assert.equal(HERO_TYPES.roam_3.maxHP, 1600, 'Layia');
  assert.deepEqual([sp('mage_6', 'egnamita_q').baseDamage, sp('mage_6', 'egnamita_q').apRatio], [60, 0.55]);
  const er = sp('mage_6', 'egnamita_r');
  assert.deepEqual([er.baseDamage, er.apRatio, er.cooldown], [100, 0.75, 11]);
  assert.deepEqual([sp('mage_3', 'shallah_q').baseDamage, sp('mage_3', 'shallah_q').apRatio], [40, 0.7]);
  assert.deepEqual([HERO_TYPES.support_7.maxHP, HERO_TYPES.support_7.maxMana], [1900, 280], 'Nova');
});

test('1.6.3 : Sinys stocke 55 % des dégâts subis en Rage', () => {
  const { g } = setup();
  const sinys = newGame({ seed: 1, setup: { teams: [['solo_6', 'roam_1', 'mage_1', 'dpt_1', 'support_1'], TEAMS[1]], runes: {} } });
  const s = sinys.players[0].heroes[0];
  s.currentMana = 0; s.maxHP = s.currentHP = 99999;
  sinys._applyDamage(s, 100, sinys.players[1].heroes[0], 'physical');
  assert.equal(s.currentMana, 55);
  assert.ok(g);
});

test('1.6.3 : Cupidon — Amour fou bloque 35 % des dégâts', () => {
  const g = newGame({ seed: 2, setup: { teams: [['solo_1', 'roam_1', 'mage_1', 'dpt_4', 'support_1'], TEAMS[1]], runes: {} } });
  const cup = g.players[0].heroes[3], foe = g.players[1].heroes[0];
  cup.maxHP = cup.currentHP = 99999; cup.shield = 0;
  cup.cupidonAttackedLastTurn = new Set([foe.instanceId]);
  g._applyDamage(cup, 1000, foe, 'physical');
  assert.equal(99999 - cup.currentHP, 650);
});

test('1.6.3 : Nova — portail rouge à 3 cases, Éclipse ne coupe plus l\'or', () => {
  const { g, all, nova } = setup();
  const enemy = all.find(h => h.playerIdx === 1);
  nova.novaPortals = { red: { x: 10, y: 10 }, blue: { x: 29, y: 0 } };
  for (const [d, hit] of [[3, true], [4, false]]) {
    let pos = null;
    for (let dx = 0; dx <= d && !pos; dx++) for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = 10 + sx * dx, y = 10 + sy * (d - dx);
      if (!pos && !isWall(x, y) && !g.getHeroAt(x, y)) pos = { x, y };
    }
    enemy.position = pos; enemy.maxHP = enemy.currentHP = 99999;
    g.currentHero = enemy; g.movementLeft = enemy.pm;
    g._novaPortalTurnStart(enemy);
    assert.equal(enemy.currentHP < 99999, hit, `distance ${d}`);
  }
  // Éclipse : la zone à gold reste active (seul le soin est coupé)
  nova.novaUlt = { zoneId: 'C', turnsLeft: 3 };
  const cell = g._novaLaneCells('C').find(c => !g.getHeroAt(c.x, c.y) && !isWall(c.x, c.y));
  const ally = all.find(h => h.playerIdx === 1 && h.roleId !== 'support');
  ally.position = cell;
  makeCurrent(g, ally);
  g.endHeroTurn();
  assert.ok(ally.zoneAtEndOfTurn, 'zone à gold comptée malgré l\'Éclipse');
});
