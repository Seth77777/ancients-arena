// Patch 1.7.0 (2026-12-11, liste fournie par l'utilisateur) : 16 objets, plafond d'attaques de base
// des objets (+3), rework de Quackshot, nouveaux héros Taarav, Nejir, Penelope, Onys et Atrenus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, isWall, EQUIPMENT, HERO_TYPES } from '../engine/index.js';
import { cloneGameState } from '../engine/clone.js';

// J0 : Onys, Nejir, Taarav, Quackshot, Atrenus — J1 : Shamrock, Penelope, Vadro, Stank, Fenino
const TEAMS = [['solo_9', 'roam_7', 'mage_8', 'dpt_5', 'support_8'], ['solo_1', 'roam_8', 'mage_2', 'dpt_2', 'support_6']];

function setup(seed = 170) {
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
  if (hero.passive !== 'onys_passive') hero.currentMana = 9999;
  hero.cooldowns = {};
}

// Ligne horizontale libre (ni mur ni héros) de len cases, avec une marge libre au-dessus et dessous
function freeRow(g, len, margin = true) {
  for (let y = 4; y < 26; y++) for (let x = 3; x + len < 27; x++) {
    let ok = true;
    for (let k = 0; k < len && ok; k++) for (const dy of (margin ? [-1, 0, 1] : [0]))
      if (isWall(x + k, y + dy) || g.getHeroAt(x + k, y + dy)) ok = false;
    if (ok) return { x, y };
  }
  throw new Error('pas de ligne libre');
}

const spell = (h, id) => h.spells.find(s => s.id === id);

test('1.7.0 : les 16 objets existent et leurs recettes sont valides', () => {
  const ids = ['grande_cape_antimagie', 'masque_des_abysses', 'epee_des_morts', 'nuit_du_fleau',
    'casque_empereur_ninja', 'ceinture_runique', 'masque_dieu_guerre', 'plastron_du_gardien',
    'bouclier_anticritique', 'hache_de_guerre', 'lance_du_heros', 'epee_du_dragon', 'poing_de_rage',
    'fouet_tranchant', 'lance_de_lange', 'lame_hachoir'];
  for (const id of ids) {
    const it = EQUIPMENT[id];
    assert.ok(it, id);
    assert.ok(it.recipe.length > 0 && it.recipe.every(r => EQUIPMENT[r]), `recette de ${id}`);
    assert.ok(it.totalCost > it.combineCost, `coût total de ${id}`);
  }
});

test('1.7.0 : les objets ne donnent pas plus de +3 attaques de base', () => {
  const { g, by } = setup();
  const h = by('dpt_5');
  h.items = ['fouet_tranchant', 'lame_hachoir', 'bottes_attaquant', 'fouet_tranchant'];
  assert.equal(g._cappedItemAA(h), 3);
  h.extraAutoAttacks = 0;
  assert.equal(g._aaAllowedAtTurnStart(h), 4);
});

test('1.7.0 : Masque des Abysses — +12 % de dégâts magiques sur les ennemis proches', () => {
  const { g, by } = setup();
  const wearer = by('solo_9'), foe = by('solo_1');
  const c = freeRow(g, 4);
  wearer.position = { ...c }; foe.position = { x: c.x + 3, y: c.y };
  wearer.items = ['masque_des_abysses'];
  const before = foe.currentHP;
  g._applyDamage(foe, 100, by('mage_8'), 'magical');
  assert.equal(before - foe.currentHP, 112);
});

test('1.7.0 : Quackshot R — refusé sans charge, dégâts par charge', () => {
  const { g, by } = setup();
  const q = by('dpt_5'), foe = by('solo_1');
  const c = freeRow(g, 3);
  q.position = { ...c }; foe.position = { x: c.x + 2, y: c.y };
  makeCurrent(g, q);
  const r = spell(q, 'quackshot_r');
  assert.equal(g.castSpell(r, { hero: foe }), false);
  q.quackshotCharges = { [foe.instanceId]: 4 };
  const one = g._calcSpellDmg(q, r, foe);
  const hp = foe.currentHP;
  assert.ok(g.castSpell(r, { hero: foe }));
  assert.equal(hp - foe.currentHP, one * 4);
  assert.equal(q.quackshotCharges[foe.instanceId], undefined);
});

test('1.7.0 : Quackshot — une marque disparaît à 12 cases ou plus', () => {
  const { g, by } = setup();
  const q = by('dpt_5'), foe = by('solo_1');
  q.position = { x: 0, y: 0 };
  foe.position = { x: 20, y: 20 };
  q.quackshotCharges = { [foe.instanceId]: 3 };
  g._quackRangeCheck();
  assert.equal(q.quackshotCharges[foe.instanceId], undefined);
});

test('1.7.0 : Taarav — la boule reste où le Q l\'envoie, la Tornade attire vers elle', () => {
  const { g, by } = setup();
  const t = by('mage_8'), foe = by('solo_1');
  assert.equal(t.name, 'Taarav');
  const c = freeRow(g, 9, false);
  t.position = { ...c };
  makeCurrent(g, t);
  assert.ok(g.castSpell(spell(t, 'taarav_q'), { x: c.x + 4, y: c.y }));
  assert.deepEqual(t.taaravBall, { x: c.x + 4, y: c.y });
  foe.position = { x: c.x + 8, y: c.y };
  makeCurrent(g, t);
  const hp = foe.currentHP;
  assert.ok(g.castSpell(spell(t, 'taarav_w'), {}));
  assert.equal(g._manhattan(foe.position, t.taaravBall), 1, 'attiré à côté de la boule');
  assert.ok(foe.currentHP < hp);
});

test('1.7.0 : Taarav — l\'AD des objets s\'ajoute à l\'AP', () => {
  const { g, by } = setup();
  const t = by('mage_8');
  const ap = t.ap;
  t.items = ['black_blade'];
  g._recalcDynamicStats(t);
  assert.equal(t.ap, ap + EQUIPMENT.black_blade.stats.ad);
});

test('1.7.0 : Nejir — lance, boucliers, téléportation et croix', () => {
  const { g, by } = setup();
  const n = by('roam_7'), ally = by('solo_9'), foe = by('solo_1');
  assert.equal(n.name, 'Nejir');
  const c = freeRow(g, 10, false);
  ally.position = { ...c }; c.x++;
  n.position = { ...c };
  makeCurrent(g, n);
  // (l'allié est derrière Nejir : un héros sur la ligne bloquerait la ligne de vue)
  assert.ok(g.castSpell(spell(n, 'nejir_q'), { x: c.x + 4, y: c.y }));
  assert.deepEqual(n.nejirLance, { x: c.x + 4, y: c.y });
  assert.ok(ally.shield > 0, 'allié à ≤ 5 cases de la lance protégé');
  makeCurrent(g, n);
  assert.ok(g.castSpell(spell(n, 'nejir_w'), {}));
  assert.deepEqual(n.position, { x: c.x + 4, y: c.y });
  assert.equal(n.nejirLance, null);
  foe.position = { x: c.x + 7, y: c.y };
  makeCurrent(g, n);
  const hp = foe.currentHP;
  assert.ok(g.castSpell(spell(n, 'nejir_r'), {}));
  assert.ok(foe.currentHP < hp, 'touché à 3 cases dans la croix');
});

test('1.7.0 : Penelope — plante en fin de tour, soin allié, ennemi ralenti', () => {
  const { g, by } = setup();
  const p = by('roam_8'), ally = by('mage_2'), foe = by('solo_9');
  assert.equal(p.name, 'Penelope');
  assert.equal(p.pm, HERO_TYPES.roam_2.pm + 1);
  const c = freeRow(g, 4);
  p.position = { ...c };
  makeCurrent(g, p);
  g.endHeroTurn();
  assert.ok(g.penelopePlants.some(pl => pl.x === c.x && pl.y === c.y));
  // allié blessé : soigné, plante consommée
  p.position = { x: c.x + 3, y: c.y };
  ally.position = { ...c }; ally.currentHP = 100;
  g._checkPenelopePlants(ally);
  assert.ok(ally.currentHP > 100);
  assert.equal(g.penelopePlants.length, 0);
  // ennemi : plante détruite, −2 PM tout de suite pendant son tour
  g.penelopePlants.push({ x: c.x + 1, y: c.y, ownerId: p.instanceId, playerIdx: p.playerIdx });
  foe.position = { x: c.x + 1, y: c.y };
  makeCurrent(g, foe);
  const pm = g.movementLeft;
  g._checkPenelopePlants(foe);
  assert.equal(g.movementLeft, pm - 2);
  assert.equal(g.penelopePlants.length, 0);
});

test('1.7.0 : Penelope — les plantes sont sérialisées et clonées', () => {
  const { g } = setup();
  g.penelopePlants.push({ x: 5, y: 5, ownerId: 'x', playerIdx: 1 });
  assert.deepEqual(JSON.parse(g.serialize()).penelopePlants, [{ x: 5, y: 5, ownerId: 'x', playerIdx: 1 }]);
  const c = cloneGameState(g);
  assert.deepEqual(c.penelopePlants, g.penelopePlants);
});

test('1.7.0 : Onys — rage, Déchireuse enragée, Folie de rage', () => {
  const { g, by } = setup();
  const o = by('solo_9'), foe = by('solo_1');
  assert.equal(o.name, 'Onys');
  assert.equal(o.currentMana, 0);
  const c = freeRow(g, 3);
  o.position = { ...c }; foe.position = { x: c.x + 1, y: c.y };
  makeCurrent(g, o);
  o.currentMana = 60;
  assert.ok(g.castSpell(spell(o, 'onys_w'), {}));
  assert.ok(foe.statusEffects.some(e => e.type === 'stun'), 'étourdi au-dessus de 50 rage');
  assert.equal(o.currentMana, 20, '60 − 50 + 10');
  makeCurrent(g, o);
  const ad = o.ad, pm = o.pm, hp = o.maxHP, mv = g.movementLeft;
  assert.ok(g.castSpell(spell(o, 'onys_r'), {}));
  assert.equal(o.currentMana, 100);
  assert.deepEqual([o.ad, o.pm, o.maxHP, g.movementLeft], [ad + 50, pm + 1, hp + 300, mv + 1]);
  o.onysRTurns = 1;
  o.onysRTurns--; g._onysREnd(o);
  assert.deepEqual([o.ad, o.pm, o.maxHP], [ad, pm, hp]);
});

test('1.7.0 : Onys — les objets de mana ne changent pas sa barre de rage', () => {
  const { g, by } = setup();
  const o = by('solo_9');
  makeCurrent(g, o);
  o.gold = 99999;
  const max = o.maxMana;
  assert.ok(g.buyItem('mana_crystal'));
  assert.equal(o.maxMana, max);
});

test('1.7.0 : Atrenus — Attirance tire la cible jusqu\'à lui, +10 mana par PM', () => {
  const { g, by } = setup();
  const a = by('support_8'), foe = by('solo_1');
  assert.equal(a.name, 'Atrenus');
  const c = freeRow(g, 7);
  a.position = { ...c }; foe.position = { x: c.x + 5, y: c.y };
  makeCurrent(g, a);
  assert.ok(g.castSpell(spell(a, 'atrenus_q'), { hero: foe }));
  assert.deepEqual(foe.position, { x: c.x + 1, y: c.y });
  makeCurrent(g, a);
  a.currentMana = 0;
  assert.ok(g.moveHero(c.x, c.y + 1));
  assert.equal(a.currentMana, 10);
});

test('1.7.0 (prix) : coûts de fabrication et recettes mis à jour', () => {
  const cc = id => EQUIPMENT[id].combineCost;
  assert.equal(cc('masque_des_abysses'), 1000);
  assert.equal(cc('plaque_du_golem'), 850);
  assert.equal(cc('chapeau_de_dieu'), 1100);
  assert.ok(EQUIPMENT.livre_des_morts_vivants.recipe.includes('coeur_de_vie'));
  assert.ok(EQUIPMENT.casque_necrometien.recipe.includes('coeur_de_vie'));
  assert.deepEqual(EQUIPMENT.ceinture_propulsee.recipe, ['alternateur_de_puissance', 'coeur_de_vie', 'life_crystal']);
  assert.equal(EQUIPMENT.poignard_de_dieu.stats.maxHP, undefined);
});

test('1.7.0 (prix) : Œil Démoniaque donne 2 % des HP max en AP, Torche Sombre +4 % d\'AP par brûlé', () => {
  const { g, by } = setup();
  const t = by('mage_8'), foe = by('solo_1'), foe2 = by('roam_8');
  t.items = ['oeil_demoniaque'];
  const ap0 = t.ap;
  g._recalcDynamicStats(t);
  assert.equal(t.ap, ap0 + Math.floor(t.maxHP * 0.02));
  t.items = ['torche_sombre'];
  g._recalcDynamicStats(t);
  t.ap = 100; t._torcheAP = 0;
  foe.dots = [{ dmgPerTurn: 10, turns: 3, caster: t, type: 'magical', label: 'Torche Sombre' }];
  foe2.dots = [{ dmgPerTurn: 10, turns: 3, caster: t, type: 'magical', label: 'Torche Sombre' }];
  g._recalcDynamicStats(t);
  assert.equal(t.ap, 108);
  foe.dots = []; foe2.dots = [];
  g._recalcDynamicStats(t);
  assert.equal(t.ap, 100);
});

// ── Objets (2e lot 1.7.0) ──────────────────────────────────────

test('1.7.0 (objets 2) : données — Tueur de Dieux supprimé, Teneur d\'Arcs, recettes', () => {
  assert.equal(EQUIPMENT.tueur_de_dieux, undefined);
  assert.deepEqual(EQUIPMENT.teneur_d_arcs.stats, { critChance: 20, ad: 15 });
  assert.deepEqual(EQUIPMENT.arc_perforant_anges.recipe, ['arc_percant', 'teneur_d_arcs']);
  assert.equal(EQUIPMENT.boule_de_piques.passive, undefined);
  for (const it of Object.values(EQUIPMENT)) assert.ok((it.recipe || []).every(r => EQUIPMENT[r]), it.id);
});

test('1.7.1 : Armure de Stal\'noth renvoie 5 + 33 % de l\'Armure en dégâts magiques', () => {
  const { g, by } = setup();
  const tank = by('solo_1'), atk = by('solo_9');
  tank.items = ['armure_de_stalnoth']; tank.armor = 30;
  atk.mr = 0; atk.shield = 0;
  const hp = atk.currentHP;
  g._applyDamage(tank, 100, atk, 'physical');
  assert.equal(hp - atk.currentHP, Math.floor(5 + 0.33 * 30));
  assert.ok(atk.hemorrhageTurns >= 1);
});

test('1.7.0 (objets 2) : Blason Glorieux — +7 % de dégâts subis après un débuff, −1 CD sur un sort qui étourdit', () => {
  const { g, by } = setup();
  const p = by('roam_8'), foe = by('solo_9');
  p.items = ['blason_glorieux'];
  foe.shield = 0;
  g.currentHero = p;
  g._applySpellEffects({ effects: [{ type: 'slow', pmReduction: 1, turns: 1 }] }, [foe]);
  let hp = foe.currentHP;
  g._applyDamage(foe, 100, p, 'raw');
  assert.equal(hp - foe.currentHP, 107);
  g.globalTurn += 2;
  hp = foe.currentHP;
  g._applyDamage(foe, 100, p, 'raw');
  assert.equal(hp - foe.currentHP, 100, 'fini après 2 tours');
  // Fleuraison (étourdit) : recharge 10 − 1 (objet) − 1 (Blason) = 8
  const c = freeRow(g, 3);
  p.position = { ...c }; foe.position = { x: c.x + 2, y: c.y };
  makeCurrent(g, p);
  p.cdReduction = 1;
  assert.ok(g.castSpell(spell(p, 'penelope_r'), { x: c.x + 2, y: c.y }));
  assert.equal(p.cooldowns.penelope_r, 8);
});

test('1.7.0 (objets 2) : Épée de Mana → Épée de l\'Ange : 1000 de mana au total avec le passif, AD = 2 % du mana max', () => {
  const { g, by } = setup();
  const h = by('dpt_5');
  h.items = ['epee_de_mana'];
  h.maxMana += 500 + 700;   // stats de l'objet + passif rempli
  g._recalcDynamicStats(h);
  const ad = h.ad, mana = h.maxMana;
  assert.equal(h._manaAD, Math.floor(mana * 0.02));
  g._transformItem(h, 'epee_de_mana', 'epee_ange');
  assert.equal(h.maxMana, mana - 200, 'objet T4 : 300 + 700 du passif = 1000 (Épée de Mana : 500)');
  assert.ok(h.currentMana <= h.maxMana);
  g._recalcDynamicStats(h);
  assert.equal(h.ad, ad + Math.floor(h.maxMana * 0.02) - Math.floor(mana * 0.02));
});

test('1.7.0 (objets 2) : Lame Tueuse — les boucliers reçus ensuite sont réduits de 50 % pendant 3 tours', () => {
  const { g, by } = setup();
  const atk = by('dpt_5'), foe = by('solo_1');
  atk.items = ['lame_tueuse_boucliers'];
  foe.shield = 0;
  g._applyDamage(foe, 10, atk, 'raw');
  foe.shield += 200;
  g._shieldCutCheck();
  assert.equal(foe.shield, 100);
  g.globalTurn += 3;
  foe.shield += 200;
  g._shieldCutCheck();
  assert.equal(foe.shield, 300, 'plus de réduction après 3 tours');
});

test('1.7.0 (objets 3) : données — Épée Cinglante supprimée, recettes et coûts', () => {
  assert.equal(EQUIPMENT.epee_cinglante, undefined);
  assert.deepEqual(EQUIPMENT.couperet_du_demon.recipe, ['white_walker_hammer', 'coeur_de_vie', 'grande_pioche']);
  assert.deepEqual(EQUIPMENT.combattant_antimage.recipe, ['lame_antimagie', 'marteau_sinad']);
  assert.deepEqual(EQUIPMENT.lame_electrique.stats, { ap: 45, ad: 45, extraAutoAttacks: 1 });
  assert.deepEqual(EQUIPMENT.fleau_du_chevalier_bleu.stats, { ad: 40, maxHP: 450 });
  assert.deepEqual(EQUIPMENT.blue_blade.stats, { maxMana: 80, cdReduction: 1 });
  for (const [id, cc] of [['arc_des_morts', 150], ['combattant_antimage', 750], ['revolver_d_or', 525], ['lame_d_infini', 725],
    ['lame_electrique', 425], ['feu_follet', 500], ['canon_de_feu', 650], ['epee_ensanglantee', 325], ['couperet_du_demon', 225],
    ['fleau_du_chevalier_bleu', 500], ['black_blade', 400], ['faux_bleue_du_mal', 500], ['blue_blade', 900]])
    assert.equal(EQUIPMENT[id].combineCost, cc, id);
});

test('1.7.0 (objets 3) : Combattant Anti-Mage — bouclier magique et vol de vie sous 30 % des HP', () => {
  const { g, by } = setup();
  const h = by('solo_1'), mage = by('mage_8');
  h.items = ['combattant_antimage'];
  h.shield = 0; h.currentHP = h.maxHP;
  const ls = h.lifeSteal || 0;
  g._applyDamage(h, Math.floor(h.maxHP * 0.5), mage, 'magical');
  assert.equal(h.antimageShield ?? 0, 0, 'reste au-dessus de 30 % : rien');
  const bonusAD = Math.max(0, h.ad - g._baseAD(h));
  const shield = Math.floor(200 + bonusAD * (h.po > 1 ? 1.2 : 1.5));
  const hp = h.currentHP;
  g._applyDamage(h, Math.floor(h.maxHP * 0.3), mage, 'magical');
  assert.equal(hp - h.currentHP, Math.max(0, Math.floor(h.maxHP * 0.3) - shield), 'le bouclier encaisse déjà le coup');
  assert.equal(h.lifeSteal, ls + 15);
  assert.equal(h.antimageUntil, g.globalTurn + 2);
});

test('1.7.0 (objets 3) : Canon de Feu — 4e attaque arme la suivante (+2 PO, +40 dégâts magiques)', () => {
  const { g, by } = setup();
  const h = by('solo_9'), foe = by('solo_1');
  h.items = ['canon_de_feu'];
  const c = freeRow(g, h.po + 4);
  h.position = { ...c };
  foe.position = { x: c.x + h.po, y: c.y };
  foe.maxHP = foe.currentHP = 99999; foe.shield = 0;
  for (let i = 0; i < 4; i++) { makeCurrent(g, h); assert.ok(g.autoAttack(foe)); }
  assert.equal(h.canonCharged, true);
  foe.position = { x: c.x + h.po + 2, y: c.y };
  makeCurrent(g, h);
  const before = g.log.length;
  assert.ok(g.autoAttack(foe), 'portée +2');
  assert.ok(g.log.slice(before).some(l => /Canon de Feu : −\d+ dégâts magiques/.test(l.text ?? l)));
  assert.equal(h.canonCharged, false);
  makeCurrent(g, h);
  assert.equal(g.autoAttack(foe), false, 'portée normale ensuite');
});

test('1.7.0 (objets 3) : Épée Ensanglantée — vol de vie en trop → bouclier permanent (max 345)', () => {
  const { g, by } = setup();
  const h = by('dpt_5'), foe = by('solo_1');
  h.items = ['epee_ensanglantee']; h.lifeSteal = 15;
  h.currentHP = h.maxHP - 10;
  foe.maxHP = foe.currentHP = 99999; foe.shield = 0;
  g._applyDamage(foe, 1000, h, 'physical');   // 150 de vol de vie : 10 soignés, 140 en bouclier
  assert.equal(h.currentHP, h.maxHP);
  assert.equal(h.bloodShield, 140);
  g._applyDamage(foe, 5000, h, 'physical');
  assert.equal(h.bloodShield, 345, 'plafond');
  g.globalTurn += 10;
  const hp = h.currentHP;
  g._applyDamage(h, 300, foe, 'raw');
  assert.equal(h.currentHP, hp, 'absorbé par le bouclier');
  assert.equal(h.bloodShield, 45);
});

test('1.7.0 (objets 3) : Couperet du Démon — réduction d\'armure sur les dégâts physiques seulement', () => {
  const { g, by } = setup();
  const h = by('solo_9'), foe = by('solo_1');
  h.items = ['couperet_du_demon'];
  foe.maxHP = foe.currentHP = 99999; foe.shield = 0;
  g._applyDamage(foe, 10, h, 'magical');
  assert.equal(foe.armorShred || 0, 0);
  g._applyDamage(foe, 10, h, 'physical');
  assert.ok(foe.armorShred > 0);
});

test('1.7.0 : passif UNIQUE Lame Enchantée — un seul objet de la famille Lame Bleue s\'applique', () => {
  const { g, by } = setup();
  const h = by('dpt_5');
  h.items = ['blue_blade', 'faux_bleue_du_mal', 'holy_trinity'];
  makeCurrent(g, h);
  assert.equal(g._bladeProc(h, false), null, 'il faut une attaque renforcée');
  assert.equal(g._bladeProc(h, true), 'holy_trinity', 'priorité');
  assert.equal(g._bladeProc(h, true), null, '1 fois par tour');
  h._bladeProcTurn = -1; h.items = ['blue_blade', 'faux_bleue_du_mal'];
  assert.equal(g._bladeProc(h, true), 'faux_bleue_du_mal');
  for (const id of ['blue_blade', 'faux_bleue_du_mal', 'holy_trinity', 'gantelet_refroidissant'])
    assert.match(EQUIPMENT[id].passive, /UNIQUE — Lame Enchantée/, id);
});

test('1.7.0 (objets 4) : données — nouveaux objets, bottes et recettes', () => {
  assert.deepEqual(EQUIPMENT.diamant_de_glace.recipe, ['plastron_du_gardien', 'bouclier_gele']);
  assert.deepEqual(EQUIPMENT.arc_multiple.stats, { extraAutoAttacks: 1, critChance: 25 });
  assert.deepEqual(EQUIPMENT.coeur_de_vie.recipe, ['life_crystal']);
  assert.deepEqual(EQUIPMENT.gantelet_refroidissant.stats, { maxMana: 250, cdReduction: 1, armor: 15, maxHP: 300 });
  assert.deepEqual(EQUIPMENT.boots_of_celerity.stats, { pm: 2, maxHP: 250, cdReduction: 1 });
  assert.deepEqual(EQUIPMENT.bottes_attaquant.recipe, ['simple_boots', 'petit_arc']);
  assert.deepEqual(EQUIPMENT.bottes_assassin.stats, { pm: 2 });
  assert.equal(EQUIPMENT.simple_boots.combineCost, 300);
  const { g } = setup();
  assert.equal(g._armorPenFlat({ items: ['bottes_assassin'] }), 6);
  assert.equal(g._mrPenFlat({ items: ['sorcerer_boots'] }), 6);
});

test('1.7.0 (objets 4) : Diamant de Glace — −1 attaque de base à ≤ 7 cases (minimum 1)', () => {
  const { g } = setup();
  const h = g.currentHero;
  const foe = g.players[1 - h.playerIdx].heroes[0];
  h.items = ['petit_arc']; h.extraAutoAttacks = 1;
  const c = freeRow(g, 8);
  h.position = { ...c }; foe.position = { x: c.x + 7, y: c.y };
  g._startHeroTurn();
  assert.equal(g.autoAttacksAllowed, 2);
  foe.items = ['diamant_de_glace'];
  g._startHeroTurn();
  assert.equal(g.autoAttacksAllowed, 1);
  h.items = []; h.extraAutoAttacks = 0;
  g._startHeroTurn();
  assert.equal(g.autoAttacksAllowed, 1, 'minimum 1');
});

test('1.7.0 (objets 4) : Bottes Anti-Sort — ralentissements réduits de 1 PM', () => {
  const { g } = setup();
  const h = g.currentHero;
  h.items = ['anti_spell_boots'];
  h.statusEffects = [{ type: 'slow', pmReduction: 2, turns: 1 }];
  g._startHeroTurn();
  assert.equal(g.movementLeft, h.pm - 1);
});

test('1.7.0 (objets 4) : Bottes Renforcées −10 % et Arc Multiple (60 % autour de la cible)', () => {
  const hit = ({ boots = false, arc = false, onSide = false } = {}) => {
    const { g, by } = setup();
    const h = by('solo_9'), foe = by('solo_1'), foe2 = by('roam_8'), far = by('mage_2');
    h.items = arc ? ['arc_multiple'] : []; h.critChance = 0;
    const c = freeRow(g, 11, false);
    h.position = { ...c }; foe.position = { x: c.x + (onSide ? 4 : 1), y: c.y }; foe2.position = { x: c.x + (onSide ? 1 : 4), y: c.y }; far.position = { x: c.x + 10, y: c.y };
    for (const f of [foe, foe2, far]) { f.maxHP = f.currentHP = 99999; f.shield = 0; f.armor = 0; }
    if (boots) foe.items = ['reinforced_boots'];
    makeCurrent(g, h);
    assert.ok(g.autoAttack(onSide ? foe2 : foe));
    assert.equal(g.autoAttacksUsed, 1);
    return { main: 99999 - foe.currentHP, side: 99999 - foe2.currentHP, far: 99999 - far.currentHP };
  };
  const plain = hit(), boots = hit({ boots: true }), arc = hit({ arc: true });
  assert.equal(boots.main, Math.floor(plain.main * 0.9));
  assert.equal(plain.side, 0);
  assert.equal(arc.side, Math.floor(hit({ onSide: true }).side * 0.6), '60 % d\'un coup direct');
  assert.equal(arc.far, 0, 'au-delà de 5 cases');
});

test('1.7.0 (objets 4) : Armure de la Vie — +12 % des HP max des objets', () => {
  const { g, by } = setup();
  const h = by('solo_1');
  const max = h.maxHP;
  h.items = ['armure_de_la_vie', 'coeur_de_vie'];
  g._recalcDynamicStats(h);
  assert.equal(h.maxHP, max + Math.floor((1000 + 200) * 0.12));
  h.items = [];
  g._recalcDynamicStats(h);
  assert.equal(h.maxHP, max);
});

test('1.7.0 (objets 5) : Marteau Divin supprimé, Trinité / Enchanteur / Protection / Sanctuaire', () => {
  assert.equal(EQUIPMENT.marteau_divin, undefined);
  assert.deepEqual(EQUIPMENT.holy_trinity.stats, { ad: 36, cdReduction: 1, extraAutoAttacks: 1, maxHP: 333 });
  assert.deepEqual(EQUIPMENT.enchanteur_rouge.stats, { ap: 45, manaRegenPct: 125, healEfficiency: 10 });
  assert.deepEqual(EQUIPMENT.protection_divine.recipe, ['coeur_de_vie', 'coeur_de_courage']);
  assert.equal(EQUIPMENT.sanctuaire_de_lune.combineCost, 500);
});

test('1.7.0 (objets 5) : Sanctuaire de Lune — 30 % du soin à l\'allié le plus blessé à ≤ 8 cases, sinon à la cible', () => {
  const { g, by } = setup();
  const sup = by('support_8'), a = by('dpt_5'), b = by('roam_7'), far = by('mage_8');
  sup.items = ['sanctuaire_de_lune'];
  const c = freeRow(g, 12, false);
  a.position = { ...c }; b.position = { x: c.x + 3, y: c.y }; far.position = { x: c.x + 11, y: c.y };
  for (const h of [a, b, far]) h.currentHP = h.maxHP;
  b.currentHP = Math.floor(b.maxHP / 2); far.currentHP = 1;
  a.currentHP -= 300;
  let snap = g._allySupportSnap(sup);
  a.currentHP += 100;
  const bHp = b.currentHP;
  g._allySupportProcs(sup, snap);
  assert.equal(b.currentHP - bHp, 30, 'allié blessé à ≤ 8 cases (le plus loin est ignoré)');
  b.currentHP = b.maxHP;
  snap = g._allySupportSnap(sup);
  a.shield = (a.shield || 0) + 100;
  const aSh = a.shield;
  g._allySupportProcs(sup, snap);
  assert.equal(a.shield - aSh, 35, 'aucun blessé à ≤ 8 cases : la cible reçoit les 35 %');
});

test('1.7.0 (objets 6) : Hydre (2 % / 3 % à chaque attaque) et Lame de Nargoth (embuscade)', () => {
  const run = (items, lastHit) => {
    const { g, by } = setup();
    const h = by('solo_9'), foe = by('solo_1'), foe2 = by('roam_8');
    h.items = items; h.critChance = 0;
    if (lastHit !== undefined) h._lastHitEnemyTurn = lastHit;
    const c = freeRow(g, 6, false);
    h.position = { ...c }; foe.position = { x: c.x + 1, y: c.y }; foe2.position = { x: c.x + 4, y: c.y };
    for (const f of [foe, foe2]) { f.maxHP = f.currentHP = 99999; f.shield = 0; f.armor = 0; f.mr = 0; }
    makeCurrent(g, h);
    assert.ok(g.autoAttack(foe));
    return { g, h, main: 99999 - foe.currentHP, side: 99999 - foe2.currentHP };
  };
  const plain = run([]);
  const hy = run(['hydre_de_poseidon']);
  assert.equal(hy.side, Math.floor(hy.h.maxHP * 0.03));
  assert.ok(hy.main > plain.main, 'bonus de 2 % sur la cible');
  const amb = run(['lame_de_nargoth']);
  assert.ok(amb.g.log.some(l => /embuscade/.test(l.text ?? l)), 'jamais touché d\'ennemi : embuscade');
  const no = run(['lame_de_nargoth'], 170);
  assert.ok(!no.g.log.some(l => /embuscade/.test(l.text ?? l)), 'ennemi touché récemment : rien');
});

test('1.7.0 (objets 7) : objets T4 = 1000 de mana avec le passif ; Sceptres : AP selon le mana bonus', () => {
  for (const id of ['sceptre_ange', 'epee_ange', 'diademe_de_la_reine'])
    assert.equal(EQUIPMENT[id].stats.maxMana + EQUIPMENT[id].stats.manaOnSpellMax, 1000, id);
  assert.equal(EQUIPMENT.compagnon_fidele, undefined);
  const { g, by } = setup();
  const h = by('mage_8');
  const base = HERO_TYPES.mage_8.maxMana;
  h.maxMana = base + 1000;
  h.items = ['sceptre_de_mana'];
  g._recalcDynamicStats(h);
  assert.equal(h._sceptreAP, 10);
  h.items = ['sceptre_ange'];
  g._recalcDynamicStats(h);
  assert.equal(h._sceptreAP, 20);
});

test('1.7.0 (objets 7) : Couronne du Gladiateur — un seul allié protégé, à ≤ 6 cases', () => {
  const { g, by } = setup();
  const w = by('solo_9'), near = by('roam_7'), other = by('dpt_5'), foe = by('solo_1');
  w.items = ['couronne_du_gladiateur'];
  const c = freeRow(g, 12, false);
  w.position = { ...c }; near.position = { x: c.x + 2, y: c.y }; other.position = { x: c.x + 4, y: c.y };
  assert.equal(g._gladiatorWard(w), near);
  const wHp = w.currentHP;
  other.shield = 0; near.shield = 0; w.shield = 0;
  g._applyDamage(other, 100, foe, 'raw');
  assert.equal(w.currentHP, wHp, 'l\'autre allié n\'est pas protégé');
  g._applyDamage(near, 100, foe, 'raw');
  assert.equal(wHp - w.currentHP, 14);
  near.position = { x: c.x + 7, y: c.y }; other.position = { x: c.x + 11, y: c.y };
  for (const h of g.players[w.playerIdx].heroes) if (h !== w && h !== near && h !== other) h.position = null;
  assert.equal(g._gladiatorWard(w), null, 'personne à ≤ 6 cases');
});

test('1.7.0 (objets 7) : Diadème — soin de 0,8 % du mana max sur un allié soigné récemment, CD 3', () => {
  const { g, by } = setup();
  const w = by('support_8'), a = by('dpt_5'), foe = by('solo_1');
  w.items = ['diademe_de_la_reine']; w.maxMana = 2000;
  const c = freeRow(g, 4, false);
  w.position = { ...c }; a.position = { x: c.x + 3, y: c.y };
  a.currentHP = a.maxHP - 1000; a.shield = 0;
  const snap = g._allySupportSnap(w);
  a.currentHP += 100;
  g._allySupportProcs(w, snap);
  assert.equal(a.currentHP, a.maxHP - 900 + 10, '+0,5 % du mana max');
  let hp = a.currentHP;
  g._applyDamage(a, 50, foe, 'raw');
  assert.equal(a.currentHP, hp - 50 + 16, 'soin de 0,8 %');
  hp = a.currentHP;
  g._applyDamage(a, 50, foe, 'raw');
  assert.equal(a.currentHP, hp - 50, 'recharge');
});
