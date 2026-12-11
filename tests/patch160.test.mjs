// Patch Alpha 1.6.0 (2026-12-07, liste fournie par l'utilisateur) : résistances de base, zones de
// soin, pénétrations, famille Lame Bleue 1 fois par tour, Épées en Cercle, Zaler Q double, héros.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, HERO_TYPES, EQUIPMENT, isWall } from '../engine/index.js';

const TEAMS = [['solo_5', 'roam_6', 'mage_4', 'dpt_7', 'support_4'], ['solo_7', 'roam_1', 'mage_3', 'dpt_6', 'support_3']];

function makeCurrent(g, hero) {
  g.currentHero = hero;
  g.movementLeft = 6; g.actionsUsed = 0; g.autoAttacksUsed = 0; g.autoAttacksAllowed = 1;
  g.spellsUsed = {}; g.canBuy = false;
}

// Partie dont tous les héros sont rangés sur les bords ; `id` devient le héros courant
function setup(id, seed = 160) {
  const g = newGame({ seed, log: true, setup: { teams: TEAMS } });
  const all = g.players.flatMap(p => p.heroes);
  const parks = [];
  for (let y = 0; y < 30 && parks.length < 10; y++) for (let x = 0; x < 30 && parks.length < 10; x++)
    if (!isWall(x, y) && (y < 2 || y > 27)) parks.push({ x, y });
  all.forEach((h, i) => { h.position = parks[i]; });
  const hero = all.find(h => h.id === id);
  hero.currentMana = 9999; hero.cooldowns = {};
  makeCurrent(g, hero);
  return { g, hero, foes: g.players[1 - hero.playerIdx].heroes };
}

// Ligne horizontale libre de `len` cases
function findRow(g, len) {
  for (let y = 4; y < 26; y++) for (let x = 2; x + len < 28; x++) {
    let ok = true;
    for (let i = 0; i < len && ok; i++) if (isWall(x + i, y) || g.getHeroAt(x + i, y)) ok = false;
    if (ok) return { x, y };
  }
  return null;
}

const logsSince = (g, n) => g.log.slice(n).map(l => l.text ?? l);

test('1.6.0 : tous les héros nommés commencent avec 10 d\'armure et 10 de RM', () => {
  const named = Object.values(HERO_TYPES).filter(t => t.portrait);
  assert.ok(named.length >= 30);
  for (const t of named) assert.deepEqual([t.armor, t.mr], [10, 10], t.name);
});

test('1.6.0 : pénétrations fixes des objets', () => {
  const { g } = setup('dpt_7');
  const pen = items => g._armorPenFlat({ items });
  assert.equal(pen(['dague_destructrice']), 4, 'Dague Destructrice (1.7.0)');
  assert.equal(pen(['revolver_d_or']), 4.5, 'Révolver d\'Or (1.7.0)');
  for (const id of ['anneau_divin', 'lame_tueuse_boucliers', 'lame_de_nargoth']) assert.equal(pen([id]), 6, id);
  assert.equal(pen(['lame_du_ninja']), 7, 'Lame du Ninja (1.7.0)');
  assert.equal(pen(['bottes_assassin']), 6, 'Bottes Assassines (1.7.0)');
  assert.equal(pen(['lame_du_ninja', 'bottes_assassin']), 13, 'cumulable');
  assert.equal(g._mrPenFlat({ items: ['sorcerer_boots'] }), 6, 'Bottes du Sorcier (1.7.0)');
  assert.equal(g._mrPenFlat({ items: ['furie_magique'] }), 10);
});

test('Faux Bleue du Mal ne donne plus de mana (1.7.0 ; 300 en 1.6.0)', () => {
  assert.equal(EQUIPMENT.faux_bleue_du_mal.stats.maxMana, undefined);
});

test('1.6.0 : statistiques et sorts modifiés', () => {
  const T = HERO_TYPES, sp = (h, id) => T[h].spells.find(s => s.id === id);
  const ana = Object.values(T).find(t => t.name === 'Anastasia');
  const shana = Object.values(T).find(t => t.name === 'Shana');
  assert.deepEqual([ana.maxHP, ana.maxMana, ana.manaRegen], [1900, 280, 30], 'Anastasia');
  assert.deepEqual([shana.maxHP, shana.maxMana, shana.manaRegen], [1800, 340, 30], 'Shana');
  const sw = shana.spells.find(s => s.healBase === 100), sr = shana.spells.find(s => s.healBase === 120);
  assert.ok(sw && sr, 'Shana W 100 / R 120');
  assert.deepEqual([sw.healApRatio, sr.healApRatio], [1.2, 0.7]);
  assert.equal(T.dpt_7.maxHP, 1800, 'Zaler');
  assert.deepEqual([sp('support_4', 'sharagoth_q').range, T.support_4.spells.at(-1).cooldown], [1, 11], 'Sharagoth');
  const shallahR = sp('mage_3', 'shallah_r');
  assert.deepEqual([shallahR.cooldown, shallahR.baseDamage, shallahR.apRatio], [13, 35, 0.4], 'Shallah R');
});

test('1.6.0 : passifs de la famille Lame Bleue une seule fois par tour (Zaler Q lancé deux fois)', () => {
  const { g, hero: zaler, foes } = setup('dpt_7');
  const row = findRow(g, 6);
  zaler.position = { x: row.x, y: row.y };
  const a = foes[0];
  a.position = { x: row.x + 3, y: row.y };
  a.armor = 0; a.shield = 0; a.currentHP = a.maxHP = 99999;
  zaler.items.push('blue_blade'); zaler.cdReduction = 3;
  const q = zaler.spells.find(s => s.id === 'zaler_q');
  const Q = 110 + Math.floor(1.2 * zaler.ad);
  let hp = a.currentHP;
  assert.ok(g.castSpell(q, { x: row.x + 1, y: row.y }));
  assert.equal(hp - a.currentHP, Q + 72, '1er lancer : Lame Bleue (1,2 × 60)');
  hp = a.currentHP;
  assert.ok(g.castSpell(q, { x: row.x + 1, y: row.y }), '2e lancer autorisé');
  assert.equal(hp - a.currentHP, Q, '2e lancer : pas de Lame Bleue');
});

test('1.6.0 : Zaler Q — 2 lancers par tour seulement si la recharge réduite passe sous 1', () => {
  const { g, hero: zaler } = setup('dpt_7');
  const q = zaler.spells.find(s => s.id === 'zaler_q');
  zaler.cdReduction = 0; assert.equal(g.spellMaxUses(zaler, q), 1);
  zaler.cdReduction = 2; assert.equal(g.spellMaxUses(zaler, q), 1, 'recharge 1 : pas sous 1');
  zaler.cdReduction = 3; assert.equal(g.spellMaxUses(zaler, q), 2);
  const row = findRow(g, 6);
  zaler.position = { x: row.x, y: row.y };
  const a = g.players[1].heroes[0];
  a.position = { x: row.x + 3, y: row.y }; a.currentHP = a.maxHP = 99999;
  assert.ok(g.castSpell(q, { x: row.x + 1, y: row.y }));
  assert.ok(g.castSpell(q, { x: row.x + 1, y: row.y }));
  assert.equal(g.castSpell(q, { x: row.x + 1, y: row.y }), false, 'pas de 3e lancer');
});

test('1.6.0 : Épées en Cercle — 2 % des HP max sur les 3 premières AA du tour si +500 HP max', () => {
  const { g, hero, foes } = setup('dpt_7');
  const t = foes[0];
  t.armor = 0; t.shield = 0; t.maxHP = t.currentHP = hero.maxHP + 1000;
  const hit = () => { const hp = t.currentHP; g._epeesEnCercle(hero, t); return hp - t.currentHP; };
  const pct = Math.floor(t.maxHP * 0.02);
  assert.deepEqual([hit(), hit(), hit(), hit()], [pct, pct, pct, 0]);
  g.heroTurnIndex++;                      // tour suivant : compteur remis à zéro
  assert.equal(hit(), pct);
  t.maxHP = hero.maxHP + 499;
  g.heroTurnIndex++;
  assert.equal(hit(), 0, 'écart < 500 HP max : rien');
});

test('1.6.0 : Poing de Destinée donne +35 HP max en mêlée (et non +50)', () => {
  const { g, hero: sal, foes } = setup('solo_5');
  sal.runeId = 'poing_de_destinee'; sal.po = 1; sal._r12FirstAaDone = false;
  const row = findRow(g, 3);
  sal.position = { x: row.x, y: row.y };
  const f = foes[0];
  f.position = { x: row.x + 1, y: row.y }; f.currentHP = f.maxHP = 99999;
  const max0 = sal.maxHP;
  assert.ok(g.autoAttack(f));
  assert.equal(sal.maxHP - max0, 35);
});

test('1.6.0 : passif Salena 20 + 0,3 AP ; passif Chronos +120 PO par sort', () => {
  const { g, hero: sal, foes } = setup('solo_5');
  sal.ap = 100;
  const row = findRow(g, 3);
  sal.position = { x: row.x, y: row.y };
  const f = foes[0];
  f.position = { x: row.x + 1, y: row.y }; f.mr = 0; f.shield = 0; f.currentHP = f.maxHP = 99999;
  let n = g.log.length;
  assert.ok(g.autoAttack(f));
  assert.ok(logsSince(g, n).some(t => t.includes('Passif : −50 dégâts magiques')), logsSince(g, n).join('\n'));

  const chronos = g.players[0].heroes.find(h => h.id === 'mage_4');
  chronos.currentMana = 9999; chronos.cooldowns = {};
  makeCurrent(g, chronos);
  const gold0 = g.players[0].gold ?? chronos.gold;
  n = g.log.length;
  const crow = findRow(g, 4);
  chronos.position = { x: crow.x, y: crow.y };
  assert.ok(g.castSpell(chronos.spells.find(s => s.id === 'chronos_w'), { x: crow.x + 2, y: crow.y }));
  assert.ok(logsSince(g, n).some(t => t.includes('Passif : +120 PO')));
  assert.ok((g.players[0].gold ?? chronos.gold) - gold0 >= 120);
});
