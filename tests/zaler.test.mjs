// ============================================================
// Zaler (dpt_7) — Laser Beam, Champ de Force, Magnetic Zone, passif
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, HERO_TYPES, isWall } from '../engine/index.js';

const Q_DMG = 110 + 72;   // Laser Beam : 110 + 1,2 × 60 AD, cible sans armure
const TEAMS = [['solo_1', 'roam_6', 'mage_5', 'dpt_7', 'support_4'], ['solo_7', 'roam_1', 'mage_7', 'dpt_6', 'support_5']];

function makeCurrent(g, hero) {
  g.currentHero = hero;
  g.movementLeft = 6;
  g.actionsUsed = 0;
  g.autoAttacksUsed = 0;
  g.autoAttacksAllowed = 1;
  g.spellsUsed = {};
  g.canBuy = false;
}

// Partie avec Zaler courant ; tous les autres héros rangés sur la ligne y = 29/0 loin de tout
function setup(seed = 31) {
  const g = newGame({ seed, setup: { teams: TEAMS } });
  const zaler = g.players[0].heroes.find(h => h.id === 'dpt_7');
  const foes = g.players[1].heroes;
  const allies = g.players[0].heroes.filter(h => h !== zaler);
  // Place les héros inutiles sur des cases libres éloignées (coins)
  const parks = [];
  for (let y = 0; y < 30 && parks.length < 10; y++) for (let x = 0; x < 30 && parks.length < 10; x++)
    if (!isWall(x, y) && (y < 2 || y > 27)) parks.push({ x, y });
  [...allies, ...foes].forEach((h, i) => { h.position = parks[i]; });
  zaler.currentMana = 9999; zaler.cooldowns = {};
  foes.forEach(f => { f.armor = 0; f.shield = 0; });
  makeCurrent(g, zaler);
  return { g, zaler, foes, allies, spell: id => zaler.spells.find(s => s.id === id) };
}

// Ligne horizontale de `len` cases (y fixe), éventuellement avec un mur au milieu
function findRow(g, len, wallAt = -1) {
  for (let y = 4; y < 26; y++) for (let x = 2; x + len < 28; x++) {
    let ok = true;
    for (let i = 0; i < len && ok; i++) {
      const w = isWall(x + i, y);
      if (i === wallAt ? !w : (w || g.getHeroAt(x + i, y))) ok = false;
    }
    if (ok) return { x, y };
  }
  return null;
}

test('Zaler : statistiques et sorts', () => {
  const t = HERO_TYPES.dpt_7;
  assert.equal(t.name, 'Zaler');
  assert.deepEqual([t.maxHP, t.pm, t.ad, t.ap, t.manaRegen, t.hpRegen, t.maxMana, t.po], [1800, 4, 60, 0, 30, 30, 340, 5]);
  const [q, w, r] = t.spells;
  assert.deepEqual([q.range, q.manaCost, q.cooldown, q.baseDamage, q.adRatio], [7, 90, 3, 110, 1.2]);
  assert.deepEqual([w.manaCost, w.cooldown, w.shieldAmount, w.adShieldRatio], [80, 4, 180, 0.5]);
  assert.deepEqual([r.range, r.manaCost, r.cooldown], [6, 80, 8]);
});

test('Laser Beam : premier ennemi seulement, ne consomme pas l\'attaque de base, sans critique', () => {
  const { g, zaler, foes, spell } = setup();
  const row = findRow(g, 6);
  assert.ok(row, 'ligne libre');
  zaler.position = { x: row.x, y: row.y };
  const [a, b] = foes;
  a.position = { x: row.x + 3, y: row.y };
  b.position = { x: row.x + 5, y: row.y };
  zaler.critChance = 100;
  const hpA = a.currentHP, hpB = b.currentHP;
  assert.ok(g.castSpell(spell('zaler_q'), { x: row.x + 1, y: row.y }));
  assert.equal(hpA - a.currentHP, Q_DMG, '110 + 1,2 × 60, aucun critique');
  assert.equal(b.currentHP, hpB, 'la 2e cible derrière n\'est pas touchée');
  assert.equal(g.autoAttacksUsed, 0, 'attaque de base toujours disponible');
  assert.equal(g.actionsUsed, 1);
  assert.equal(zaler.cooldowns.zaler_q, 3);
});

test('Laser Beam : traverse les murs et déclenche Lame Bleue', () => {
  const { g, zaler, foes, spell } = setup();
  const row = findRow(g, 5, 2);
  assert.ok(row, 'ligne avec un mur au milieu');
  zaler.position = { x: row.x, y: row.y };
  const a = foes[0];
  a.position = { x: row.x + 4, y: row.y };
  zaler.items.push('blue_blade');
  const hp = a.currentHP;
  assert.ok(g.castSpell(spell('zaler_q'), { x: row.x + 1, y: row.y }));
  assert.equal(hp - a.currentHP, Q_DMG + 72, '+1,2 × AD de base (Lame Bleue, 1.7.0)');
});

test('Laser Beam : refusé sans ennemi sur la ligne (aucun effet)', () => {
  const { g, zaler, spell } = setup();
  const row = findRow(g, 8);
  zaler.position = { x: row.x, y: row.y };
  const mana = zaler.currentMana;
  assert.equal(g.apply({ type: 'CAST', spell: 'zaler_q', x: row.x + 1, y: row.y }), false);
  assert.equal(zaler.currentMana, mana);
});

test('Magnetic Zone : les autres ennemis de la zone prennent les dégâts ; passif −1 par Q', () => {
  const { g, zaler, foes, spell } = setup();
  const row = findRow(g, 6);
  zaler.position = { x: row.x, y: row.y };
  const [a, b, c] = foes;
  a.position = { x: row.x + 3, y: row.y };
  // b et c ailleurs, hors de la ligne ; seul b est dans la zone
  b.position = { x: 15, y: 15 };
  c.position = { x: 15, y: 21 };
  if (isWall(15, 15) || isWall(15, 21)) { b.position = c.position = null; }
  // zone posée directement (évite les contraintes de portée de ce test) : 6×6 de (14,14) à (19,19)
  zaler.zalerZone = { x0: 14, y0: 14, turnsLeft: 2 };
  zaler.cooldowns.zaler_r = 5;
  const hpA = a.currentHP, hpB = b.currentHP, hpC = c.currentHP;
  assert.ok(g.castSpell(spell('zaler_q'), { x: row.x + 1, y: row.y }));
  assert.equal(hpA - a.currentHP, Q_DMG, 'cible principale (hors zone)');
  if (b.position) {
    assert.equal(hpB - b.currentHP, Q_DMG, 'ennemi dans la zone : mêmes dégâts');
    assert.equal(c.currentHP, hpC, 'ennemi hors zone : rien');
  }
  assert.equal(zaler.cooldowns.zaler_r, 4, 'recharge restante du R −1 (une fois par Q)');
});

test('Magnetic Zone : lancer, portée 6, zone 6×6, recharge dès le lancer', () => {
  const { g, zaler, spell } = setup();
  zaler.position = { x: 10, y: 10 };
  if (isWall(10, 10)) zaler.position = { x: 12, y: 12 };
  const p = zaler.position;
  assert.equal(g.castSpell(spell('zaler_r'), { x: p.x + 7, y: p.y }), false, 'hors de portée');
  assert.ok(!zaler.cooldowns.zaler_r, 'lancer refusé : pas de recharge');
  assert.ok(g.castSpell(spell('zaler_r'), { x: p.x + 3, y: p.y + 3 }));
  assert.deepEqual(zaler.zalerZone, { x0: p.x + 1, y0: p.y + 1, turnsLeft: 2 });
  assert.equal(zaler.cooldowns.zaler_r, 8, 'recharge de 8 dès le lancer');
  assert.ok(g._inZalerZone(zaler.zalerZone, { x: p.x + 1, y: p.y + 1 }));
  assert.ok(g._inZalerZone(zaler.zalerZone, { x: p.x + 6, y: p.y + 6 }));
  assert.ok(!g._inZalerZone(zaler.zalerZone, { x: p.x + 7, y: p.y + 6 }));
  assert.ok(!g._inZalerZone(zaler.zalerZone, { x: p.x, y: p.y + 3 }));
  // clone / sérialisation : la zone suit le héros
  assert.deepEqual(g.clone().players[0].heroes.find(h => h.id === 'dpt_7').zalerZone, zaler.zalerZone);
  zaler.zalerZone.turnsLeft--;                       // (début du tour suivant)
  assert.ok(zaler.zalerZone);
});

test('Champ de Force : bouclier 180 + 0,5 AD jusqu\'au prochain tour', () => {
  const { g, zaler, spell } = setup();
  zaler.shield = 0; zaler.shieldTurnsLeft = 0;
  assert.ok(g.castSpell(spell('zaler_w')));
  assert.equal(zaler.shield, 180 + 30);
  assert.equal(zaler.shieldTurnsLeft, 1);
});

// ── Équilibrage du 2026-12-06 (même livraison que Zaler) ──────────────
test('Stank : 60 AD, 320 mana, Appel 140 + 0,9 AD ; Gros Calibre sans effets à l\'impact', async () => {
  const { EQUIPMENT } = await import('../engine/index.js');
  const t = HERO_TYPES.dpt_2;
  assert.deepEqual([t.ad, t.maxMana], [60, 320]);
  assert.equal(t.spells.find(s => s.id === 'stank_r').adRatio, 0.9);
  assert.equal(EQUIPMENT.gantelet_refroidissant.combineCost, 800, 'Gantelet : 800 g (1.7.0 ; 100 g le 2026-12-06)');

  const teams = [['solo_1', 'roam_6', 'mage_5', 'dpt_2', 'support_4'], TEAMS[1]];
  const g = newGame({ seed: 41, setup: { teams } });
  const stank = g.players[0].heroes.find(h => h.id === 'dpt_2');
  const [a, b] = g.players[1].heroes;
  const row = findRow(g, 6);
  stank.position = { x: row.x, y: row.y };
  a.position = { x: row.x + 3, y: row.y };
  b.position = { x: row.x + 4, y: row.y };
  [a, b].forEach(f => { f.armor = 0; f.mr = 0; f.shield = 0; f.currentHP = f.maxHP = 99999; });
  stank.items.push('lame_du_diable', 'poignard_de_dieu');
  stank.ap = 100; stank.critChance = 0;
  makeCurrent(g, stank);
  assert.ok(g.autoAttack(a));
  assert.equal(b.maxHP - b.currentHP, Math.floor(Math.floor(60 * 0.5) * 0.5), 'splash = 50 % de l\'AA seulement (AA = 0,5×AD depuis 1.7.1)');
});

test('1.6.0 — Trinité 3 × AD de base ; Gantelet 3 × armure + 2 × AD de base ; Faux Bleue 3 × AD de base', () => {
  const run = item => {
    const { g, zaler, foes, spell } = setup();
    const row = findRow(g, 6);
    zaler.position = { x: row.x, y: row.y };
    const a = foes[0];
    a.position = { x: row.x + 3, y: row.y };
    a.mr = 0; a.currentHP = a.maxHP = 99999;
    // +40 AD d'objets : ne doit pas compter (seule l'AD de base, 60, sert aux ratios)
    zaler.items.push(item); zaler.armor = 20; zaler.ad += 40;
    assert.ok(g.castSpell(spell('zaler_q'), { x: row.x + 1, y: row.y }));
    return a.maxHP - a.currentHP - (110 + Math.floor(1.2 * 100));   // en plus des dégâts du rayon
  };
  assert.equal(run('holy_trinity'), 180, 'Trinité : 3 × 60');
  assert.equal(run('gantelet_refroidissant'), 3 * 20 + 120, 'Gantelet : 3 × 20 + 2 × 60');
  assert.equal(run('faux_bleue_du_mal'), 180, 'Faux Bleue : 3 × 60');
});

test('Frigiel 7 % HP max, Vadro Q 0,65 AP, critiques ×3 / ×6, Faëna +10 % par 10 AD', () => {
  assert.equal(HERO_TYPES.mage_2.spells.find(s => s.id === 'vadro_q').apRatio, 0.65);
  const { g, zaler, foes } = setup();
  // Frigiel : 7 % des HP max de la cible en bruts par sort (via _applySpellDamage)
  const frigiel = { ...zaler, passive: 'dans_la_chair' };
  const foe = foes[0];
  foe.currentHP = foe.maxHP = 2000; foe.shield = 0;
  g._applySpellDamage(frigiel, { damageType: 'physical' }, foe, 0);
  assert.equal(foe.maxHP - foe.currentHP, 140, '7 % de 2000');
  // critiques
  const h = { items: [], passive: null, ad: 100 };
  assert.equal(g._aaCritMult(h), 3);
  h.items = ['lame_d_infini'];
  assert.equal(g._aaCritMult(h), 3.9);   // 1.7.0 : 1,3 × le critique normal (avant 6)
  h.passive = 'faena_passive';                 // 100 AD → 10 tranches × 10 % = +1
  assert.equal(g._aaCritMult(h), 4.9);
  h.items = [];
  assert.equal(g._aaCritMult(h), 4);
});

test('Zaler : actions légales générées (Q par direction, R sur case)', () => {
  const { g, zaler, foes } = setup();
  const row = findRow(g, 6);
  zaler.position = { x: row.x, y: row.y };
  foes[0].position = { x: row.x + 3, y: row.y };
  const acts = g.legalActions({ strict: true });
  assert.ok(acts.some(a => a.type === 'CAST' && a.spell === 'zaler_q'));
  assert.ok(acts.some(a => a.type === 'CAST' && a.spell === 'zaler_r'));
  assert.ok(acts.some(a => a.type === 'CAST' && a.spell === 'zaler_w'));
});
