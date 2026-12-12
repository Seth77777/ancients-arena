// Patch 1.7.1 (2026-12-13, liste fournie par l'utilisateur) : objets (Voyageur supprimé, Célérité,
// Sinad, Lame Noire, Petite Épée, Sceptre de Vie, Stal'noth, Lame du Diable), attaques de base à
// 0,5×AD, Maahes, Grolith, mana des zones de butin, bottes à 2 composants achetables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, isWall, EQUIPMENT, HERO_TYPES, AA_AD_RATIO, canBuyItem } from '../engine/index.js';

const TEAMS = [['solo_7', 'roam_7', 'mage_8', 'dpt_5', 'support_8'], ['solo_4', 'roam_8', 'mage_2', 'dpt_2', 'support_6']];

function setup(seed = 171) {
  const g = newGame({ seed, log: true, setup: { teams: TEAMS, runes: {} } });
  const all = g.players.flatMap(p => p.heroes);
  // Tous les héros rangés sur les bords pour isoler les effets testés
  const parks = [];
  for (let y = 0; y < 30 && parks.length < 10; y++) for (let x = 0; x < 30 && parks.length < 10; x++)
    if (!isWall(x, y) && (y < 2 || y > 27)) parks.push({ x, y });
  all.forEach((h, i) => { h.position = parks[i]; });
  const by = id => all.find(h => h.id === id);
  return { g, all, by };
}

function makeCurrent(g, hero) {
  g.currentHero = hero;
  g.movementLeft = hero.pm; g.actionsUsed = 0; g.autoAttacksUsed = 0; g.autoAttacksAllowed = 1;
  g.spellsUsed = {}; g.canBuy = true; g._buyUndo = [];
  hero.cooldowns = {};
}

test('1.7.1 : données des objets', () => {
  assert.equal(EQUIPMENT.le_voyageur, undefined);
  for (const it of Object.values(EQUIPMENT)) assert.ok((it.recipe || []).every(r => EQUIPMENT[r]), it.id);
  assert.equal(EQUIPMENT.boots_of_celerity.totalCost, 1100);
  assert.equal(EQUIPMENT.marteau_sinad.stats.ad, 20);
  assert.deepEqual(EQUIPMENT.black_blade.stats, { ad: 15, maxHP: 250 });
  assert.equal(EQUIPMENT.short_sword.combineCost, 350);
  assert.deepEqual(EQUIPMENT.sceptre_de_vie.recipe, ['short_sword']);
  assert.equal(EQUIPMENT.sceptre_de_vie.combineCost, 550);
});

test('1.7.1 : Maahes 600 mana (regen 45), Grolith Q 130 / W 110 mana', () => {
  const maahes = HERO_TYPES.solo_7, grolith = HERO_TYPES.solo_4;
  assert.equal(maahes.maxMana, 600);
  assert.equal(maahes.manaRegen, 45);
  assert.equal(grolith.spells.find(s => s.id === 'grolith_q').manaCost, 130);
  assert.equal(grolith.spells.find(s => s.id === 'grolith_w').manaCost, 110);
});

test('1.7.1 : une attaque de base inflige 0,5×AD', () => {
  assert.equal(AA_AD_RATIO, 0.5);
  const { g, by } = setup();
  const atk = by('solo_7'), tgt = by('solo_4');
  atk.position = { x: 10, y: 1 }; tgt.position = { x: 11, y: 1 };
  if (isWall(10, 1) || isWall(11, 1)) return;
  atk.items = []; atk.critChance = 0; atk.ad = 200;
  tgt.armor = 0; tgt.shield = 0; tgt.currentHP = tgt.maxHP = 99999;
  makeCurrent(g, atk);
  assert.ok(g.autoAttack(tgt));
  assert.equal(tgt.maxHP - tgt.currentHP, 100);
});

test('1.7.1 : Lame du Diable — 7 % / 5 % si la cible a 700 / 500 HP max de plus, sinon 2,5 % / 1,5 %', () => {
  const { g } = setup();
  g.globalTurn = 40;
  const me = { maxHP: 2000 };
  assert.equal(g._diablePct(true, me, { maxHP: 2700 }), 0.07);
  assert.equal(g._diablePct(true, me, { maxHP: 2699 }), 0.025);
  assert.equal(g._diablePct(false, me, { maxHP: 2500 }), 0.05);
  assert.equal(g._diablePct(false, me, { maxHP: 2499 }), 0.015);
  // Montée de 0,5 % par tour inchangée
  g.globalTurn = 2;
  assert.equal(g._diablePct(true, me, { maxHP: 1000 }), 0.01);
});

test('1.7.1 : une zone de butin rend 25 % du mana manquant au ROAM', () => {
  const { g, by } = setup();
  const roam = by('roam_7');
  g.brownSpots[0] = { ...g.brownSpots[0] };
  const spot = g.brownSpots[0];
  roam.position = { x: spot.x, y: spot.y };
  roam.currentMana = roam.maxMana - 200;
  g._checkBrownCollection(roam);
  assert.equal(roam.currentMana, roam.maxMana - 150);
  // Un héros qui n'est pas ROAM n'en profite pas
  const other = by('solo_7');
  other.currentMana = 0;
  g._brownMana(other);
  assert.equal(other.currentMana, 0);
});

test('1.7.1 : bottes à 2 composants achetables avec seulement les Bottes Simples', () => {
  const { g, by } = setup();
  const h = by('dpt_5');
  h.items = ['simple_boots']; h.gold = 5000;
  makeCurrent(g, h);
  for (const id of ['reinforced_boots', 'anti_spell_boots', 'bottes_attaquant']) {
    if (!EQUIPMENT[id]) continue;
    assert.equal(g._bootsFreed(h, EQUIPMENT[id].recipe), 1, id);
    assert.ok(canBuyItem(g, id), id);
  }
  assert.ok(g.buyItem('reinforced_boots'));
  assert.ok(h.items.includes('reinforced_boots') && !h.items.includes('simple_boots'));
});
