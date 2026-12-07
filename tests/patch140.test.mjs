// ============================================================
// Patch 1.4.0 — Noyala : Invocation de Loups (coût, recharge, 3 loups max)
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

test('zones (carte 1.4.0) : partage pondéré centre 1,4 / côtés 1,2 / soin 1 ; Supports exclus ; Sud 500 g', async () => {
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
  // 500 g partagés entre les 2 DPT seulement : 1,4 / (1,4 + 1)
  assert.equal(got(dpt0), Math.floor(500 * 1.4 / 2.4));
  assert.equal(got(dpt1), Math.floor(500 * 1 / 2.4));
  assert.equal(got(sup0), 0, 'Support : ne compte pas, ne gagne rien');
  assert.equal(E.ZONE_CENTER_WEIGHT, 1.4);
  assert.equal(E.ZONE_SIDE_WEIGHT, 1.2);
});

test('zones de soin : 25 % des HP manquants au tour 1, −1 point par tour, plancher 15 % (1.6.0), son équipe seulement ; 20 % du mana manquant constant', async () => {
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
  g.globalTurn = 1;
  assert.equal(endTurnAt(own), 2250, '25 % de 1000 au tour 1');
  assert.equal(endTurnAt(own), 2250, 'sans recharge');
  assert.equal(endTurnAt(enemyZone), 2000, 'zone adverse : pas de soin');
  g.globalTurn = 6;
  assert.equal(endTurnAt(own), 2200, '20 % au tour 6');
  g.globalTurn = 11;
  assert.equal(endTurnAt(own), 2150, '15 % au tour 11');
  g.globalTurn = 60;
  assert.equal(endTurnAt(own), 2150, 'plancher 15 % ensuite');
  assert.deepEqual([1, 2, 6, 11, 21, 40].map(E.healZonePct), [0.25, 0.24, 0.2, 0.15, 0.15, 0.15]);

  // Mana : 20 % du mana manquant, même quand le soin est à 0 % ; pas en zone adverse
  const endTurnMana = pos => {
    hero.maxMana = 1000; hero.currentMana = 500; hero.position = { ...pos };
    g.currentHero = hero; g.endHeroTurn(); return hero.currentMana;
  };
  g.globalTurn = 1;
  assert.equal(endTurnMana(own), 600, '20 % de 500');
  g.globalTurn = 60;
  assert.equal(endTurnMana(own), 600, 'toujours 20 % au tour 60');
  assert.equal(endTurnMana(enemyZone), 500, 'zone adverse : rien');
});

test('Faucille Spectrale : 75g une fois par tour sur un coup, devient Faucille Noire à 600g', () => {
  const g = newGame({ seed: 140, setup: { teams: TEAMS } });
  const sup = g.players[0].heroes.find(h => h.id === 'support_1');
  const solo = g.players[0].heroes.find(h => h.id === 'solo_7');
  const enemy = g.players[1].heroes[0];

  // réservé aux Supports, et la Faucille Noire n'est pas achetable
  makeCurrent(g, solo); g.canBuy = true; solo.gold = 9999;
  assert.equal(g.buyItem('faucille_spectrale'), false);
  makeCurrent(g, sup); g.canBuy = true; sup.gold = 9999;
  assert.equal(g.buyItem('faucille_spectrale'), true);
  assert.equal(sup.goldPerTurn >= 75, true);

  enemy.currentHP = enemy.maxHP = 99999;
  enemy.invincibleTurnsLeft = 0;
  for (let t = 0; t < 8; t++) {
    g.globalTurn = 100 + t;
    makeCurrent(g, sup);
    const gold = sup.gold;
    g._applyDamage(enemy, 10, sup);
    g._applyDamage(enemy, 10, sup);           // 2e coup du même tour : rien
    assert.equal(sup.gold - gold, 75, `tour ${t}`);
    if (t < 7) assert.ok(sup.items.includes('faucille_spectrale'));
  }
  assert.ok(sup.items.includes('faucille_noire'), 'transformée après 8 coups (600g)');
  assert.ok(!sup.items.includes('faucille_spectrale'));

  // hors de son propre tour (ex. dégâts sur la durée) : pas de gold
  g.globalTurn = 200;
  const ad = sup.ad;
  makeCurrent(g, solo);
  sup.items.push('faucille_spectrale');
  const gold = sup.gold;
  g._applyDamage(enemy, 10, sup);
  assert.equal(sup.gold, gold);
  sup.items.pop();
  assert.equal(ad, sup.ad);
});

test('objets 1.4.0 : Anneau du Mage Mineur, Anneau Magique, Faux Noire, Voyageur, Compagnon (Support)', async () => {
  const E = await import('../engine/index.js');
  const g = newGame({ seed: 141, setup: { teams: TEAMS } });
  const all = g.players.flatMap(p => p.heroes);
  all.forEach((h, i) => { h.position = { x: 1, y: 7 + i }; });
  const mage = g.players[0].heroes.find(h => h.roleId === 'mage');
  const enemy = g.players[1].heroes[0];
  const healP2 = E.HEAL_ZONES.find(h => h.playerIdx === 1).cells[0];
  enemy.position = { ...healP2 };
  enemy.currentHP = enemy.maxHP = 99999;

  // Anneau du Mage Mineur : +5 AP par dégât magique sur un ennemi en zone de soin, max 10
  makeCurrent(g, mage); g.canBuy = true; mage.gold = 9999;
  assert.ok(g.buyItem('minor_mage_ring'));
  const ap0 = mage.ap;
  g._applyDamage(enemy, 10, mage, 'physical');
  assert.equal(mage.ap, ap0, 'dégâts physiques : rien');
  for (let i = 0; i < 12; i++) g._applyDamage(enemy, 10, mage, 'magical');
  assert.equal(mage.ap, ap0 + 50);
  enemy.position = { x: 1, y: 30 };
  mage.mageRingStacks = 9; mage.ap = ap0 + 45;
  g._applyDamage(enemy, 10, mage, 'magical');
  assert.equal(mage.mageRingStacks, 9, 'ennemi hors zone de soin : rien');

  // 3 tours globaux → perte d'un cumul
  const runGlobalTurn = () => { const t = g.globalTurn; while (g.globalTurn === t) g.endHeroTurn(); };
  runGlobalTurn(); runGlobalTurn();
  assert.equal(mage.mageRingStacks, 9);
  runGlobalTurn();
  assert.equal(mage.mageRingStacks, 8);
  assert.equal(mage.ap, ap0 + 40);

  // Anneau Magique : 10 % du mana manquant en zone de soin de son équipe
  const g2 = newGame({ seed: 142, setup: { teams: TEAMS } });
  const h2 = g2.currentHero;
  h2.items.push('magic_ring');
  h2.position = { ...E.HEAL_ZONES.find(h => h.playerIdx === h2.playerIdx).cells[0] };
  h2.currentMana = h2.maxMana - 200;
  g2.endHeroTurn();
  // anneau : 10 % de 200 → manque 180 ; puis la zone elle-même (2026-12-06) : 20 % de 180 → manque 144
  assert.equal(h2.currentMana, h2.maxMana - 144);

  // Faux Noire : +25g au centre d'une zone, rien sur un côté
  const g3 = newGame({ seed: 143, setup: { teams: TEAMS } });
  const h3 = g3.currentHero;
  h3.items.push('black_scythe');
  const free = set => [...set].map(k => k.split(',').map(Number)).find(([x, y]) => !g3.getHeroAt(x, y));
  const [cx, cy] = free(E.ZONE_CENTER_CELL_SET);
  h3.position = { x: cx, y: cy };
  const gold3 = h3.gold;
  g3.endHeroTurn();
  assert.equal(h3.gold - gold3, 25);
  assert.equal(E.EQUIPMENT.black_scythe.stats.goldPerTurn, undefined);

  // Le Voyageur : 30g aux alliés ≤ 6 cases même en zone ; Compagnon : 40g pour un Support
  assert.equal(E.EQUIPMENT.le_voyageur.stats.goldPerTurn, 30);
  assert.equal(E.EQUIPMENT.soldier_dagger.passive.includes('25 HP'), true);
});

test('Mur de haine (Sharagoth) : bloque la ligne de vue des ennemis, pas celle des alliés', () => {
  const g = newGame({ seed: 144, setup: { teams: TEAMS } });
  const all = g.players.flatMap(p => p.heroes);
  all.forEach((h, i) => { h.position = { x: 1, y: 3 + i * 2 }; });
  const ally = g.players[0].heroes[0], foe = g.players[1].heroes[0];
  // ligne y = 20, x 10 → 14, mur en (12, 19..21) posé par le joueur 0
  ally.position = { x: 10, y: 20 };
  foe.position  = { x: 10, y: 20 };
  g.hateWalls = [{ cells: [{ x: 12, y: 19 }, { x: 12, y: 20 }, { x: 12, y: 21 }], ownerPlayerIdx: 0, turnsLeft: 2 }];
  foe.position = { x: 10, y: 22 };
  const target = { x: 14, y: 20 };
  assert.ok(g._hasLineOfSight(ally.position, target), 'allié : voit à travers');
  foe.position = { x: 10, y: 20 }; ally.position = { x: 10, y: 22 };
  assert.ok(!g._hasLineOfSight(foe.position, target), 'ennemi : bloqué');
});

test('en ligne : les noms des héros et des sorts restent dans la langue du joueur qui reçoit', () => {
  const host = newGame({ seed: 145, setup: { teams: TEAMS } });
  const h0 = host.players[0].heroes[0];
  const frName = h0.name, frSpell = h0.spells[0].name;
  // hôte en coréen : ses héros portent des noms coréens, son journal aussi
  const state = JSON.parse(host.serialize());
  state.players[0].heroes[0].name = '그롤리스';
  state.players[0].heroes[0].spells[0].name = '바위 던지기';
  state.log.push('그롤리스 — 바위 던지기 : −50 HP');
  const guest = newGame({ seed: 1, setup: { teams: TEAMS } });
  guest.applySerializedState(state);
  const g0 = guest.players[0].heroes[0];
  assert.equal(g0.name, frName);
  assert.equal(g0.spells[0].name, frSpell);
  assert.equal(guest.log.at(-1), `${frName} — ${frSpell} : −50 HP`);
});

test('Decigeno : le bonus du passif s\'applique déjà aux dégâts du sort qui consomme les PM', () => {
  const run = (pm, targetAlly = false) => {
    const g = newGame({ seed: 7, setup: { teams: [['solo_7', 'roam_4', 'mage_3', 'dpt_1', 'support_1'], TEAMS[1]] } });
    const deci = g.players[0].heroes.find(h => h.id === 'dpt_1');
    const enemy = targetAlly ? g.players[0].heroes.find(h => h.id === 'solo_7') : g.players[1].heroes.find(h => h.id === 'solo_4');
    enemy.maxHP = enemy.currentHP = 99999; enemy.armor = 0; enemy.shield = 0;
    makeCurrent(g, deci);
    g.movementLeft = pm;
    deci.currentMana = deci.maxMana = 9999; deci.cooldowns = {};
    const ok = g.castSpell(deci.spells.find(s => s.id === 'decigeno_r'), { hero: enemy });
    return { ok, lost: 99999 - enemy.currentHP, pm: g.movementLeft, pct: deci.decigenoDmgPct || 0 };
  };
  const base = run(0), boosted = run(2);
  assert.ok(base.ok && boosted.ok);
  assert.equal(boosted.pm, 0, 'PM consommés');
  assert.equal(boosted.pct, 30, '+15 % par PM');
  assert.equal(boosted.lost, Math.floor(base.lost * 1.3), 'bonus appliqué aux dégâts de ce sort');
  // sort refusé (cible alliée) : PM et bonus rendus
  const refused = run(2, true);
  assert.deepEqual([refused.ok, refused.pm, refused.pct], [false, 2, 0]);
});

test('pièges ennemis : pas de passage en diagonale entre deux pièges (rangée en escalier)', async () => {
  const { isWall } = await import('../engine/index.js');
  const g = newGame({ seed: 11, setup: { teams: [['solo_7', 'roam_4', 'mage_3', 'dpt_1', 'support_1'], TEAMS[1]] } });
  const deci = g.players[0].heroes.find(h => h.id === 'dpt_1');
  const mover = g.players[1].heroes[0];
  // zone libre 4×4 (ni mur ni héros)
  let ox = -1, oy = -1;
  for (let y = 2; y < 26 && ox < 0; y++) for (let x = 2; x < 26 && ox < 0; x++) {
    let free = true;
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) if (isWall(x + dx, y + dy) || g.getHeroAt(x + dx, y + dy)) free = false;
    if (free) { ox = x; oy = y; }
  }
  assert.ok(ox >= 0, 'zone libre trouvée');
  const trap = (x, y) => ({ x, y, turnsLeft: 99, permanent: true, playerIdx: deci.playerIdx, ownerHero: deci,
                            baseDamage: 80, adRatio: 1.3, apRatio: 0, damageType: 'physical' });
  g.traps = [trap(ox + 1, oy + 1), trap(ox + 2, oy + 2)];          // escalier : (1,1) et (2,2)
  mover.position = { x: ox + 1, y: oy + 2 };                        // sous le 1er piège, à gauche du 2e
  makeCurrent(g, mover);
  g.movementLeft = 2;
  const reach = new Set(g.getReachableCells().map(c => `${c.x},${c.y}`));
  assert.ok(!reach.has(`${ox + 2},${oy + 1}`), 'la case de l\'autre côté n\'est pas atteignable en diagonale');
  assert.equal(g.moveHero(ox + 2, oy + 1), false, 'déplacement refusé');
  // sans le 2e piège, la diagonale redevient possible
  g.traps = [trap(ox + 1, oy + 1)];
  assert.ok(new Set(g.getReachableCells().map(c => `${c.x},${c.y}`)).has(`${ox + 2},${oy + 1}`));
  // marcher SUR un piège reste possible (et le déclenche)
  g.traps = [trap(ox + 1, oy + 1), trap(ox + 2, oy + 2)];
  const hp = mover.currentHP;
  assert.ok(g.moveHero(ox + 1, oy + 1));
  assert.ok(mover.currentHP < hp, 'piège déclenché');
});