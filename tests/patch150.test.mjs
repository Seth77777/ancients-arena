// ============================================================
// Patch 1.5.0 — équilibrage des héros (stats, Hornet W, Cupidon W, Maahes Q, Sharagoth, Sylvia)
// (zones de soin à efficacité décroissante : tests/patch140.test.mjs, test « zones de soin »)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, HERO_TYPES } from '../engine/index.js';

function makeCurrent(g, hero) {
  g.currentHero = hero;
  g.movementLeft = 6;
  g.actionsUsed = 0;
  g.autoAttacksUsed = 0;
  g.autoAttacksAllowed = 1;
  g.spellsUsed = {};
  g.canBuy = false;
}

// ── Équilibrage 1.5.0 ─────────────────────────────────────────────
const BAL = [['solo_1', 'roam_6', 'mage_5', 'dpt_4', 'support_4'], ['solo_7', 'roam_1', 'mage_7', 'dpt_6', 'support_5']];
// zone libre w×h (ni mur ni héros) : coin haut-gauche
function freeArea(g, isWall, w, h) {
  for (let y = 2; y < 26; y++) for (let x = 2; x < 26; x++) {
    let ok = true;
    for (let dy = 0; dy < h && ok; dy++) for (let dx = 0; dx < w && ok; dx++) if (isWall(x + dx, y + dy) || g.getHeroAt(x + dx, y + dy)) ok = false;
    if (ok) return { x, y };
  }
  return null;
}

test('équilibrage : nouvelles statistiques', () => {
  const T = HERO_TYPES;
  const pick = id => [T[id].maxHP, T[id].maxMana, T[id].hpRegen, T[id].manaRegen, T[id].ad, T[id].pm];
  assert.deepEqual(pick('solo_4'), [2300, 400, 45, 30, 50, 3], 'Grolith');
  assert.deepEqual(pick('solo_5'), [1900, 400, 30, 35, 50, 4], 'Salena');
  assert.deepEqual(pick('solo_2'), [2100, 400, 30, 30, 60, 4], 'Frigiel');
  assert.deepEqual(pick('dpt_5'), [2000, 300, 30, 30, 65, 4], 'Quackshot');
  assert.deepEqual(pick('mage_6'), [1800, 400, 20, 35, 50, 4], 'Egnamita');
  assert.deepEqual(['solo_6', 'dpt_3', 'dpt_4', 'support_2', 'support_3'].map(id => T[id].hpRegen), [35, 30, 30, 30, 30],
    'regen HP Sinys, Faëna, Cupidon, Shana, Anastasia');
  const sp = (h, id) => T[h].spells.find(s => s.id === id);
  assert.deepEqual([sp('mage_2', 'vadro_q').cooldown, sp('mage_2', 'vadro_w').cooldown], [3, 4]);
  assert.equal(sp('solo_3', 'ondine_q').manaCost, 90);
  assert.equal(sp('dpt_4', 'cupidon_w').cooldown, 4);
  assert.deepEqual([sp('solo_1', 'shamrock_r').baseDamage, sp('solo_1', 'shamrock_r').apRatio], [180, 0.6]);
});

test('Maahes Q : 140 + 0,8 × AD bonus (l\'AD de base ne compte pas)', () => {
  const g = newGame({ seed: 21, setup: { teams: BAL.slice().reverse() } });
  const maahes = g.players[0].heroes.find(h => h.id === 'solo_7');
  const q = maahes.spells.find(s => s.id === 'maahes_q');
  const foe = g.players[1].heroes.find(h => h.id === 'mage_5');
  foe.armor = 0; maahes.shield = 0;
  assert.equal(g._calcSpellDmg(maahes, q, foe), 140, 'AD de base seule : 140');
  maahes.ad += 50;
  assert.equal(g._calcSpellDmg(maahes, q, foe), 180, '+50 AD bonus : +40');
});

test('Sharagoth : Mur de haine 5 cases à portée 3, Terrain conquis 230 + 0,3 AP', async () => {
  const { isWall } = await import('../engine/index.js');
  const g = newGame({ seed: 22, setup: { teams: BAL } });
  const sha = g.players[0].heroes.find(h => h.id === 'support_4');
  const w = sha.spells.find(s => s.id === 'sharagoth_w'), q = sha.spells.find(s => s.id === 'sharagoth_q');
  const a = freeArea(g, isWall, 5, 4);
  assert.ok(a, 'zone libre');
  sha.position = { x: a.x + 2, y: a.y };
  makeCurrent(g, sha); sha.currentMana = 9999; sha.cooldowns = {};
  assert.ok(g.castSpell(w, { x: a.x + 2, y: a.y + 3 }));
  assert.deepEqual(g.hateWalls.at(-1).cells.map(c => c.x), [a.x, a.x + 1, a.x + 2, a.x + 3, a.x + 4]);
  const foe = g.players[1].heroes[0];
  sha.ap = 100; foe.mr = 0;
  assert.equal(g._calcSpellDmg(sha, q, foe), 260);
});

test('Hornet W : attaque de base renforcée (Lame Bleue), bonus et vol de PM sur cible marquée', () => {
  const run = ({ castW, marked = false, blade = false }) => {
    const g = newGame({ seed: 23, setup: { teams: BAL } });
    const hornet = g.players[0].heroes.find(h => h.id === 'roam_6');
    const foe = g.players[1].heroes.find(h => h.id === 'solo_7');
    const all = g.players.flatMap(p => p.heroes);
    all.forEach((h, i) => { h.position = { x: 1, y: 2 + i * 2 }; });
    hornet.position = { x: 14, y: 14 }; foe.position = { x: 15, y: 14 };
    foe.maxHP = foe.currentHP = 99999; foe.armor = 0; foe.shield = 0; foe.movementLeft = 3;
    if (blade) hornet.items.push('blue_blade');
    if (marked) hornet.hornetHarpoonedTargets[foe.instanceId] = g.globalTurn + 2;
    makeCurrent(g, hornet); hornet.currentMana = 9999; hornet.cooldowns = {};
    if (castW) assert.ok(g.castSpell(hornet.spells.find(s => s.id === 'hornet_w'), { x: hornet.position.x, y: hornet.position.y }));
    const pm = g.movementLeft;
    assert.ok(g.autoAttack(foe));
    return { lost: 99999 - foe.currentHP, pmGain: g.movementLeft - pm, foePm: foe.movementLeft, ad: hornet.ad, baseAD: g._baseAD(hornet) };
  };
  const plain = run({ castW: false }), boosted = run({ castW: true });
  assert.equal(boosted.lost - plain.lost, Math.floor(30 + 0.6 * plain.ad), 'bonus 30 + 0,6 AD sur l\'attaque');
  const bladed = run({ castW: true, blade: true });
  assert.equal(bladed.lost - boosted.lost, Math.floor(1.2 * plain.baseAD), 'Lame Bleue déclenchée');
  const marked = run({ castW: true, marked: true });
  assert.equal(marked.lost - boosted.lost, Math.floor(15 + 0.8 * plain.ad), 'bonus sur cible marquée');
  assert.deepEqual([marked.pmGain, marked.foePm], [1, 2], 'vol de 1 PM');
});

test('Cupidon W (1.6.3) : dash, prochaine AA renforcée (Lame Bleue) +0,75 AD sans critique, pas les suivantes', async () => {
  const { isWall, MAP_SIZE } = await import('../engine/index.js');
  // case libre – mur – case libre – case libre (pour l'ennemi), en ligne
  const g0 = newGame({ seed: 24, setup: { teams: BAL } });
  let spot = null;
  for (let y = 1; y < MAP_SIZE - 1 && !spot; y++) for (let x = 1; x < MAP_SIZE - 4 && !spot; x++) {
    if (!isWall(x, y) && isWall(x + 1, y) && !isWall(x + 2, y) && !isWall(x + 3, y)) spot = { x, y };
  }
  assert.ok(spot, 'mur trouvé');
  const run = ({ castW, blade = false, crit = false }) => {
    const g = newGame({ seed: 24, setup: { teams: BAL } });
    const cup = g.players[0].heroes.find(h => h.id === 'dpt_4');
    const foe = g.players[1].heroes.find(h => h.id === 'solo_7');
    g.players.flatMap(p => p.heroes).forEach((h, i) => { h.position = { x: 0, y: i }; });
    g.players.flatMap(p => p.heroes).forEach(h => { if (h.position && isWall(h.position.x, h.position.y)) h.position = null; });
    cup.position = castW ? { ...spot } : { x: spot.x + 2, y: spot.y };
    foe.position = { x: spot.x + 3, y: spot.y };
    foe.maxHP = foe.currentHP = 99999; foe.armor = 0; foe.shield = 0;
    if (blade) cup.items.push('blue_blade');
    cup.critChance = crit ? 100 : 0;
    makeCurrent(g, cup); g.autoAttacksAllowed = 2; cup.currentMana = 9999; cup.cooldowns = {};
    if (castW) assert.ok(g.castSpell(cup.spells.find(s => s.id === 'cupidon_w'), { x: spot.x + 2, y: spot.y }));
    const hp0 = foe.currentHP;
    assert.ok(g.autoAttack(foe));
    const first = hp0 - foe.currentHP, hp1 = foe.currentHP;
    assert.ok(g.autoAttack(foe));
    return { first, second: hp1 - foe.currentHP, ad: cup.ad, baseAD: g._baseAD(cup) };
  };
  const plain = run({ castW: false }), boosted = run({ castW: true });
  const bonus = Math.floor(plain.ad * 0.75);
  assert.equal(boosted.first - plain.first, bonus, '1re AA : +0,75 AD');
  assert.equal(boosted.second, plain.second, '2e AA du tour : plus de bonus');
  const bladed = run({ castW: true, blade: true });
  assert.equal(bladed.first - boosted.first, Math.floor(1.2 * plain.baseAD), 'Lame Bleue sur la 1re AA');
  assert.equal(bladed.second, boosted.second, 'Lame Bleue une seule fois');
  const critPlain = run({ castW: false, crit: true }), critBoost = run({ castW: true, crit: true });
  assert.equal(critBoost.first - critPlain.first, bonus, 'le bonus ne critique pas');
});

test('Cupidon W : dash sans mur sur le chemin autorisé, jamais dans un mur', async () => {
  const { isWall } = await import('../engine/index.js');
  const g = newGame({ seed: 27, setup: { teams: BAL } });
  const cup = g.players[0].heroes.find(h => h.id === 'dpt_4');
  const w = cup.spells.find(s => s.id === 'cupidon_w');
  const a = freeArea(g, isWall, 3, 1);
  cup.position = { x: a.x, y: a.y };
  makeCurrent(g, cup); cup.currentMana = 9999; cup.cooldowns = {};
  const cells = g.getSpellTargets(w).cells;
  assert.ok(cells.some(c => c.x === a.x + 2 && c.y === a.y), 'case sans mur proposée');
  assert.ok(cells.every(c => !isWall(c.x, c.y)), 'aucune case mur proposée');
  assert.ok(g.castSpell(w, { x: a.x + 2, y: a.y }));
  assert.deepEqual(cup.position, { x: a.x + 2, y: a.y });
});

test('Sylvia Q : +2 attaques de base', async () => {
  const { isWall } = await import('../engine/index.js');
  const g = newGame({ seed: 25, setup: { teams: BAL.slice().reverse() } });
  const syl = g.players[0].heroes.find(h => h.id === 'dpt_6');
  const a = freeArea(g, isWall, 4, 1);
  syl.position = { x: a.x, y: a.y };
  g.sylviaTrees = [{ x: a.x + 3, y: a.y }];
  makeCurrent(g, syl); syl.currentMana = 9999; syl.cooldowns = {};
  assert.ok(g.castSpell(syl.spells.find(s => s.id === 'sylvia_q'), { x: a.x + 3, y: a.y }));
  assert.equal(g.autoAttacksAllowed, 3);
});

test('vol de vie : le soin compte dans les statistiques (écran de fin)', async () => {
  const { NULL_STATS } = await import('../engine/index.js');
  const g = newGame({ seed: 26, setup: { teams: [['solo_1', 'roam_6', 'mage_2', 'dpt_4', 'support_4'], BAL[1]] } });
  const heals = {};
  g.stats = { ...NULL_STATS, addHeal(id, a) { if (a > 0) heals[id] = (heals[id] || 0) + a; } };
  const vadro = g.players[0].heroes.find(h => h.id === 'mage_2');
  const foe = g.players[1].heroes.find(h => h.id === 'solo_7');
  foe.maxHP = foe.currentHP = 99999; foe.mr = 0; foe.shield = 0;
  vadro.currentHP = 500; vadro.ap = 100;
  g._applyDamage(foe, 200, vadro, 'magical');
  assert.equal(vadro.currentHP, 600, '50 % de vol de vie');
  assert.equal(heals.mage_2, 100, 'soin compté');
  vadro.currentHP = vadro.maxHP;
  g._applyDamage(foe, 200, vadro, 'magical');
  assert.equal(heals.mage_2, 100, 'à pleine vie : rien de plus');
});
