// ============================================================
// Patch 1.3 — mécaniques nouvelles ou modifiées (états construits à la main)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, isWall, MAP_SIZE, HEAL_ZONE_CELL_SET } from '../engine/index.js';

const TEAMS = [
  ['solo_7', 'roam_6', 'mage_3', 'dpt_3', 'support_1'],   // Maahes, Hornet, Shallah, Faëna, Voodoo
  ['solo_4', 'roam_1', 'mage_7', 'dpt_6', 'support_5'],   // Grolith, Skjer, Velna, Sylvia, Gabriel
];

function setup(runes = {}) {
  const g = newGame({ seed: 13, setup: { teams: TEAMS, runes } });
  const H = id => g.players.flatMap(p => p.heroes).find(h => h.id === id);
  return { g, H };
}

// Centre d'un rectangle dégagé (aucun mur, aucune zone de soin, aucun héros) de demi-largeur rx
// et demi-hauteur ry
function openArea(g, rx, ry = rx) {
  const blocked = (x, y) => isWall(x, y) || HEAL_ZONE_CELL_SET.has(`${x},${y}`) || g.getHeroAt(x, y);
  for (let cy = ry + 1; cy < MAP_SIZE - ry - 1; cy++) for (let cx = rx + 1; cx < MAP_SIZE - rx - 1; cx++) {
    let ok = true;
    for (let dy = -ry; dy <= ry && ok; dy++) for (let dx = -rx; dx <= rx && ok; dx++)
      if (blocked(cx + dx, cy + dy)) ok = false;
    if (ok) return { x: cx, y: cy };
  }
  throw new Error(`aucune zone dégagée ${rx}×${ry}`);
}

// Centre c tel que toutes les cases c + offset soient libres (patch 1.4.0 : la carte n'a plus de
// grand rectangle vide ; chaque test ne réserve que les cases qu'il utilise)
function openCells(g, offsets) {
  const blocked = (x, y) => isWall(x, y) || HEAL_ZONE_CELL_SET.has(`${x},${y}`) || g.getHeroAt(x, y);
  for (let cy = 1; cy < MAP_SIZE - 1; cy++) for (let cx = 1; cx < MAP_SIZE - 1; cx++)
    if (offsets.every(([dx, dy]) => cx + dx > 0 && cx + dx < MAP_SIZE - 1 && cy + dy > 0 && cy + dy < MAP_SIZE - 1 && !blocked(cx + dx, cy + dy)))
      return { x: cx, y: cy };
  throw new Error('aucune case dégagée pour ce motif');
}
const rowOffsets = (x1, x2) => Array.from({ length: x2 - x1 + 1 }, (_, i) => [x1 + i, 0]);
const diamondOffsets = (cx, r) => { const o = []; for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (Math.abs(dx) + Math.abs(dy) <= r) o.push([cx + dx, dy]); return o; };

// Rend un héros courant, avec ses ressources de début de tour
function makeCurrent(g, hero, pm = 6) {
  g.currentHero = hero;
  g.movementLeft = pm;
  g.actionsUsed = 0;
  g.autoAttacksUsed = 0;
  g.autoAttacksAllowed = 1;
  g.spellsUsed = {};
  g.canBuy = false;
}

// Avance le jeu (endHeroTurn) jusqu'à ce que `hero` soit le héros courant
function advanceTo(g, hero, beforeLast = null) {
  for (let i = 0; i < 40; i++) {
    if (g.currentHero === hero) return;
    if (beforeLast) beforeLast();
    g.endHeroTurn();
  }
  throw new Error(`${hero.name} n'est jamais devenu le héros courant`);
}

test('Shallah — Glyphe de Douleur : dégâts par PM dépensé dans la glyphe, glyphe conservée', () => {
  const { g, H } = setup();
  const shallah = H('mage_3'), foe = H('solo_4');
  const c = openCells(g, [...rowOffsets(-5, 5), ...diamondOffsets(0, 2)]);
  shallah.ap = 100;
  const spell = shallah.spells.find(s => s.id === 'shallah_q');
  assert.equal(spell.baseDamage, 40);   // 1.6.3 (avant 70 + 0,8 AP)
  assert.equal(spell.apRatio, 0.7);
  g.glyphs.push({ type: 'pain', centerX: c.x, centerY: c.y, cells: g._diamondCells(c.x, c.y, 2),
    turnsLeft: 3, playerIdx: shallah.playerIdx, ownerHero: shallah,
    baseDamage: spell.baseDamage, apRatio: spell.apRatio, damageType: spell.damageType });
  const perPM = g._reduceDmg(Math.floor(40 + 100 * 0.7), spell.damageType, foe);

  const run = (from, to) => {
    foe.maxHP = foe.currentHP = 99999;
    foe.shield = 0;
    foe.position = { x: c.x + from, y: c.y };
    makeCurrent(g, foe);
    assert.ok(g.moveHero(c.x + to, c.y), `déplacement ${from} → ${to}`);
    return 99999 - foe.currentHP;
  };
  assert.equal(run(-3, -2), perPM, '1 PM dans la glyphe');
  assert.equal(run(-3, -1), 2 * perPM, '2 PM dans la glyphe');
  assert.equal(run(-3, 0), 3 * perPM, '3 PM dans la glyphe');
  assert.equal(run(-1, -4), perPM, 'en sortant : seul le pas qui arrive dans la glyphe compte');
  assert.equal(run(-3, -5), 0, 'hors de la glyphe : rien');
  assert.equal(g.glyphs.filter(gl => gl.type === 'pain').length, 1, 'la glyphe reste en place');
});

test('Shallah — Glyphe Ultime : ennemi enfermé 2 tours + 35 + 0,4 AP (1.6.0) magiques par tour', () => {
  const { g, H } = setup();
  const shallah = H('mage_3'), foe = H('solo_4');
  const c = openCells(g, [...rowOffsets(-5, 5), ...diamondOffsets(0, 3)]);
  shallah.ap = 100;
  const spell = shallah.spells.find(s => s.id === 'shallah_r');
  assert.equal(spell.baseDamage, 35);
  assert.equal(spell.apRatio, 0.4);
  // Glyphe posée pendant le tour de Shallah (comme un vrai lancer)
  advanceTo(g, shallah);
  g.glyphs.push({ type: 'ultimate', centerX: c.x, centerY: c.y, cells: g._diamondCells(c.x, c.y, 2),
    turnsLeft: -1, shallahTurnsLeft: 2, playerIdx: shallah.playerIdx, ownerHero: shallah,
    baseDamage: spell.baseDamage, apRatio: spell.apRatio });
  const inside = (x, y) => Math.abs(x - c.x) + Math.abs(y - c.y) <= 2;

  // Dégâts au début du tour de l'ennemi enfermé, 2 fois, puis la glyphe expire
  const expected = g._reduceDmg(Math.floor(35 + g._effectiveAP(shallah) * 0.4), 'magical', foe);
  let hits = 0;
  for (let round = 0; round < 3; round++) {
    g.endHeroTurn();
    let hpBefore;
    advanceTo(g, foe, () => { foe.maxHP = foe.currentHP = 99999; foe.shield = 0; hpBefore = foe.currentHP; foe.position = { x: c.x + 1, y: c.y }; });
    const lost = hpBefore - foe.currentHP;
    if (lost > 0) { assert.equal(lost, expected); hits++; }
    if (round === 0) {
      // Enfermé : toutes les cases accessibles sont dans la glyphe ; sortir est refusé
      g.movementLeft = 6;
      const reach = g.getReachableCells(foe.position, 6);
      assert.ok(reach.length > 0 && reach.every(p => inside(p.x, p.y)), 'aucune case hors de la glyphe');
      assert.equal(g.moveHero(c.x + 4, c.y), false, 'impossible de sortir en marchant');
      assert.ok(g.moveHero(c.x - 1, c.y), 'se déplacer dans la glyphe reste possible');
    }
  }
  assert.equal(hits, 2, 'exactement 2 tours enfermé');
  assert.equal(g.glyphs.some(gl => gl.type === 'ultimate'), false, 'glyphe expirée');
});

test('Voodoo — Statue : se déclenche seule quand l\'allié le plus proche subit un contrôle', () => {
  const { g, H } = setup();
  const voodoo = H('support_1'), ally = H('solo_7'), gabriel = H('support_5');
  const statue = voodoo.spells.find(s => s.autoCast);
  assert.ok(statue, 'sort automatique');
  const c = openArea(g, 3);
  voodoo.position = { x: c.x, y: c.y };
  ally.position = { x: c.x + 2, y: c.y };
  gabriel.position = { x: c.x + 2, y: c.y + 3 };
  voodoo.currentMana = voodoo.maxMana;
  voodoo.cooldowns[statue.id] = 0;
  // Lancer manuel refusé
  makeCurrent(g, voodoo);
  assert.equal(g.castSpell(statue, { hero: ally }), false);
  // Gabriel immobilise Maahes → la statue nettoie immédiatement
  makeCurrent(g, gabriel);
  gabriel.currentMana = gabriel.maxMana;
  gabriel.cooldowns.gabriel_w = 0;
  const w = gabriel.spells.find(s => s.id === 'gabriel_w');
  const manaBefore = voodoo.currentMana;
  assert.ok(g.castSpell(w, { x: ally.position.x, y: ally.position.y }), 'Parole Divine lancée');
  assert.equal(ally.rootTurns || 0, 0, 'root retiré');
  assert.equal(voodoo.currentMana, manaBefore - statue.manaCost);
  assert.ok(voodoo.cooldowns[statue.id] > 0, 'statue en recharge');
});

test('Gabriel — Parole Divine immobilise tous les ennemis de la zone', () => {
  const { g, H } = setup();
  const gabriel = H('support_5'), a = H('solo_7'), b = H('roam_6');
  const c = openArea(g, 3);
  gabriel.position = { x: c.x, y: c.y + 3 };
  a.position = { x: c.x, y: c.y };
  b.position = { x: c.x + 1, y: c.y };
  makeCurrent(g, gabriel);
  gabriel.currentMana = gabriel.maxMana;
  const w = gabriel.spells.find(s => s.id === 'gabriel_w');
  assert.equal(w.baseDamage, 30);
  assert.ok(g.castSpell(w, { x: c.x, y: c.y }));
  assert.ok(a.rootTurns > 0 && b.rootTurns > 0);
});

test('Lame du Diable : 0,5 % par tour, plafonds 7 % (CàC, tour 14) et 5 % (distance, tour 10) — 1.7.0', () => {
  const { g } = setup();
  g.globalTurn = 4;  assert.equal(g._diablePct(true), 0.02);
  g.globalTurn = 10; assert.equal(g._diablePct(false), 0.05);
  g.globalTurn = 14; assert.ok(Math.abs(g._diablePct(true) - 0.07) < 1e-12);
  g.globalTurn = 40; assert.equal(g._diablePct(true), 0.07); assert.equal(g._diablePct(false), 0.05);
});

test('Lames Navitiennes : −1 CD par AA, au plus 2 fois par tour (1.7.0)', () => {
  const { g, H } = setup();
  const h = H('dpt_3');
  h.items.push('lames_navitiennes');
  h.cooldowns[h.spells[0].id] = 10;
  h._navitCdThisTurn = 0;
  for (let i = 0; i < 5; i++) g._onHitPerAttack(h);
  assert.equal(h.cooldowns[h.spells[0].id], 8);
});

test('Attaque Rapide : 3 AA sur la même cible → +12 %, perdu en changeant de cible, puis 3 tours de recharge', () => {
  const { g, H } = setup({ dpt_3: 'attaque_rapide' });
  const h = H('dpt_3'), t1 = H('solo_4'), t2 = H('roam_1');
  g.globalTurn = 5;
  g._attaqueRapideHit(h, t1);
  g._attaqueRapideHit(h, t1);
  assert.ok(!h._r1BonusTarget);
  g._attaqueRapideHit(h, t1);
  assert.equal(h._r1BonusTarget, t1.instanceId);
  t1.maxHP = t1.currentHP = 99999; t1.shield = 0;
  g._applyDamage(t1, 1000, h, 'physical');
  assert.equal(99999 - t1.currentHP, 1120);
  g._attaqueRapideHit(h, t2);
  assert.ok(!h._r1BonusTarget);
  assert.equal(h.runeCd, 3);
});

test('Lame Électrique : 80 dégâts magiques autour de la cible (énergie depuis la 1.7.0)', () => {
  const { g, H } = setup();
  const h = H('dpt_3'), t1 = H('solo_4'), t2 = H('roam_1');
  const c = openArea(g, 3);
  h.items.push('lame_electrique');
  t1.position = { x: c.x, y: c.y };
  t2.position = { x: c.x + 2, y: c.y };
  t2.maxHP = t2.currentHP = 99999; t2.shield = 0;
  g._applyLameElectrique(h, t1);
  assert.equal(99999 - t2.currentHP, g._reduceDmg(80, 'magical', t2, 0));
  // Énergie : +25 % par attaque, se déclenche à la 4e puis repart de 0
  const fires = [1, 2, 3, 4, 5].map(() => g._energyTick(h, 'lame_electrique', 'elecEnergy'));
  assert.deepEqual(fires, [false, false, false, true, false]);
  assert.equal(h.elecEnergy, 25);
});

test('Masque de Larme : +2 % de dégâts par tour en combat, max 10 %', () => {
  const { g, H } = setup();
  const h = H('mage_3'), t = H('solo_4');
  h.items.push('masque_de_larme');
  h.masqueStacks = 5;
  t.maxHP = t.currentHP = 99999; t.shield = 0;
  g._applyDamage(t, 1000, h, 'magical');
  assert.equal(99999 - t.currentHP, 1100);
  // L'ancien passif est conservé : un sort pose un DOT brut de 2 % des HP max pendant 3 tours
  t.dots = [];
  g._applySpellDamage(h, h.spells[0], t, 100);
  const dot = t.dots.find(d => d.label === 'Masque de Larme');
  assert.ok(dot, 'DOT du Masque posé');
  assert.equal(dot.dmgPerTurn, Math.floor(t.maxHP * 0.02));
  assert.equal(dot.type, 'raw');
  assert.equal(dot.turns, 3);
});

test('Velna — Saut lumineux : zone 1-3-5-3-1 sur les cases 4 à 8', () => {
  const { g, H } = setup();
  const velna = H('mage_7'), foe = H('solo_7');
  const c = openCells(g, [...rowOffsets(-4, 6), ...diamondOffsets(3, 2), [-2, 1], [1, 2], [4, 2]]);   // Velna en c.x-4, arrivée du dash en c.x-3
  // [distance devant l'arrivée, décalage latéral, touché ?] — ligne 1-3, zone losange centrée à 6
  for (const [d, off, expectHit] of [[3, 0, true], [4, 0, true], [5, 1, true], [6, 2, true], [8, 0, true],
    [3, 1, false], [7, 2, false], [9, 0, false]]) {
    velna.position = { x: c.x - 4, y: c.y };
    velna.cooldowns.velna_q = 0; velna.currentMana = velna.maxMana;
    foe.maxHP = foe.currentHP = 99999; foe.shield = 0;
    foe.position = { x: c.x - 3 + d, y: c.y + off };
    makeCurrent(g, velna);
    const q = velna.spells.find(s => s.id === 'velna_q');
    assert.ok(g.castSpell(q, { x: c.x - 3, y: c.y }), `dash (ennemi en ${d},${off})`);
    assert.equal(foe.currentHP < 99999, expectHit, `ennemi en ${d},${off}`);
  }
});
test('Enchanteur Rouge : +1 attaque de base à l\'allié qui a reçu un bouclier (1.7.0, avant : aura)', () => {
  const { g, H } = setup();
  const owner = H('support_1'), ally = H('dpt_3');
  owner.items.push('enchanteur_rouge');
  const snap = g._allySupportSnap(owner);
  ally.shield = (ally.shield || 0) + 100;
  g._allySupportProcs(owner, snap);
  assert.equal(ally.enchanteurUntil, g.globalTurn + 2);
  assert.equal(owner.enchanteurUntil || 0, 0, 'pas pour le porteur');
  advanceTo(g, ally);
  assert.equal(g.autoAttacksAllowed, 2 + (ally.extraAutoAttacks || 0));
});

test('Vitesse Létale : 3 tours avec AA → +1 attaque et +1 PO ; perdu après un tour sans AA', () => {
  const { g, H } = setup({ dpt_3: 'vitesse_letale' });
  const h = H('dpt_3');
  const po = h.po, extra = h.extraAutoAttacks || 0;
  advanceTo(g, h);
  h._r2ConsecTurns = 2; h._r2AaThisTurn = true;
  g.endHeroTurn();
  assert.equal(h.po, po + 1);
  assert.equal(h.extraAutoAttacks, extra + 1);
  advanceTo(g, h);
  h._r2AaThisTurn = false;
  g.endHeroTurn();
  assert.equal(h.po, po);
  assert.equal(h.extraAutoAttacks, extra);
});

test('Valeurs du patch 1.3 (données)', async () => {
  const { HERO_TYPES, EQUIPMENT, RUNES } = await import('../engine/index.js');
  assert.equal(HERO_TYPES.mage_3.maxMana, 400);
  assert.equal(HERO_TYPES.mage_2.maxHP, 1800);   // 1.4.0 : 2000 → 1800
  assert.equal(HERO_TYPES.support_4.maxHP, 2100);   // 1.4.0 : 2400 → 2100
  assert.equal(HERO_TYPES.support_6.maxHP, 2300);
  assert.equal(HERO_TYPES.support_5.maxHP, 2000);
  assert.equal(HERO_TYPES.solo_4.spells.find(s => s.id === 'grolith_q').baseDamage, 50);
  assert.equal(HERO_TYPES.mage_1.spells.find(s => s.id === 'electro_q').baseDamage, 40);
  assert.equal(EQUIPMENT.lame_d_infini.stats.ad, 75);   // 1.7.0 (70 en 1.3)
  assert.equal(EQUIPMENT.canon_de_feu.totalCost, 2550);   // 1.7.0 (2100 en 1.3)
  assert.ok(RUNES.attaque_rapide && RUNES.vitesse_letale);
});
