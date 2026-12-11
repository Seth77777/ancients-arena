// Aegis (solo_8, 2026-12-08, kit fourni par l'utilisateur, patch 1.6.0) : bouclier orienté
// (immunité aux dégâts des ennemis dans le cône 1-3-5-7…), Pivot Fracassant, Repoussement
// blindé, Impact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, HERO_TYPES, isWall } from '../engine/index.js';

const TEAMS = [['solo_8', 'roam_1', 'mage_1', 'dpt_1', 'support_3'], ['solo_2', 'roam_4', 'mage_2', 'dpt_2', 'support_2']];   // pas de Voodoo : sa Statue purgerait l'étourdissement

function makeCurrent(g, hero) {
  g.currentHero = hero;
  g.movementLeft = 6; g.actionsUsed = 0; g.autoAttacksUsed = 0; g.autoAttacksAllowed = 1;
  g.spellsUsed = {}; g.canBuy = false;
}

// Ligne sans mur [x0−1 .. x0+w] (y0), plus les rangées y0 ± 1 sur [x0−1 .. x0+3] ; les héros sont
// rangés sur les bords
function setup(w = 10) {
  const g = newGame({ seed: 8, log: true, setup: { teams: TEAMS, runes: {} } });
  const all = g.players.flatMap(p => p.heroes);
  const parks = [];
  for (let y = 0; y < 30 && parks.length < 10; y++) for (let x = 0; x < 30 && parks.length < 10; x++)
    if (!isWall(x, y) && (y < 2 || y > 27)) parks.push({ x, y });
  all.forEach((hh, i) => { hh.position = parks[i]; });
  let spot = null;
  for (let y = 3; y < 27 && !spot; y++) for (let x = 2; x + w < 28 && !spot; x++) {
    let ok = true;
    for (let dx = -1; dx <= w && ok; dx++) if (isWall(x + dx, y)) ok = false;
    for (let dx = -1; dx <= 3 && ok; dx++) if (isWall(x + dx, y - 1) || isWall(x + dx, y + 1)) ok = false;
    if (ok) spot = { x, y };
  }
  assert.ok(spot, 'zone libre');
  const aegis = g.players[0].heroes[0];
  aegis.position = { ...spot };
  aegis.currentMana = 9999; aegis.cooldowns = {};
  const foes = g.players[1].heroes;
  foes.forEach(f => { f.armor = 0; f.shield = 0; f.maxHP = f.currentHP = 99999; });
  makeCurrent(g, aegis);
  return { g, aegis, foes, spot, spell: id => aegis.spells.find(s => s.id === id) };
}

test('Aegis : statistiques de Sinys avec 400 mana, bouclier tourné vers le camp adverse', () => {
  const t = HERO_TYPES.solo_8;
  assert.equal(t.name, 'Aegis');
  assert.deepEqual([t.maxHP, t.maxMana, t.hpRegen, t.manaRegen, t.ad, t.pm, t.po, t.armor, t.mr],
    [2400, 400, 35, 30, 58, 3, 1, 10, 10]);
  const s = t.spells;
  assert.deepEqual([s[0].manaCost, s[0].range, s[0].cooldown], [80, 1, 1]);
  assert.deepEqual([s[1].manaCost, s[1].cooldown], [90, 4]);
  assert.deepEqual([s[2].manaCost, s[2].range, s[2].cooldown], [110, 2, 10]);
  const g = newGame({ seed: 1, setup: { teams: TEAMS, runes: {} } });
  assert.deepEqual(g.players[0].heroes[0].aegisDir, { dx: 1, dy: 0 });
  const g2 = newGame({ seed: 1, setup: { teams: [TEAMS[1], TEAMS[0]], runes: {} } });
  assert.deepEqual(g2.players[1].heroes[0].aegisDir, { dx: -1, dy: 0 });
});

test('Bouclier primordial : cône 1-3-5-7… devant Aegis, portée illimitée', () => {
  const { g, aegis } = setup();
  const a = aegis.position, at = (f, l) => ({ x: a.x + f, y: a.y + l });   // bouclier vers la droite
  assert.equal(g._aegisCovers(aegis, at(1, 0)), true);
  assert.equal(g._aegisCovers(aegis, at(1, 1)), false, 'diagonale juste à côté : hors du cône');
  assert.equal(g._aegisCovers(aegis, at(2, 1)), true);
  assert.equal(g._aegisCovers(aegis, at(3, -2)), true);
  assert.equal(g._aegisCovers(aegis, at(3, 3)), false);
  assert.equal(g._aegisCovers(aegis, at(20, 19)), true, 'portée illimitée');
  assert.equal(g._aegisCovers(aegis, at(-2, 0)), false, 'derrière');
  assert.equal(g._aegisCovers(aegis, at(0, 2)), false, 'sur le côté');
});

test('Bouclier primordial : dégâts d\'un ennemi dans le cône annulés (marqueur), sinon subis', () => {
  const { g, aegis, foes } = setup();
  const [f] = foes;
  const hp = aegis.currentHP;
  f.position = { x: aegis.position.x + 4, y: aegis.position.y + 1 };
  g._applyDamage(aegis, 300, f, 'magical');        // ex. sort de zone qui touche Aegis : la position de f compte
  assert.equal(aegis.currentHP, hp);
  assert.equal(aegis.aegisBlocks, 1);
  assert.ok(g.log.some(l => (l.text ?? l).includes('Bouclier primordial')));
  f.position = { x: aegis.position.x - 1, y: aegis.position.y };   // derrière
  g._applyDamage(aegis, 300, f, 'magical');
  assert.equal(aegis.currentHP, hp - 300);
  // un allié ne compte pas (pas d'immunité contre ses propres sources)
  const ally = g.players[0].heroes[1];
  ally.position = { x: aegis.position.x + 2, y: aegis.position.y };
  g._applyDamage(aegis, 10, ally, 'raw');
  assert.equal(aegis.currentHP, hp - 310);
});

test('Bouclier primordial : un loup de Noyala dans le cône est bloqué même si Noyala est derrière', () => {
  const { g, aegis, foes } = setup();
  const noyala = foes[1];                          // roam_4 = Noyala
  assert.equal(noyala.id, 'roam_4');
  noyala.position = { x: aegis.position.x - 3, y: aegis.position.y };
  g.noyalaWolves.push({ x: aegis.position.x + 1, y: aegis.position.y, hp: 100, maxHp: 100, pmLeft: 5, pm: 5,
    ownerInstanceId: noyala.instanceId, playerIdx: noyala.playerIdx, baseDamage: 50, adRatio: 1, id: 'w' });
  const hp = aegis.currentHP;
  g._wolfBite(g.noyalaWolves[0]);
  assert.equal(aegis.currentHP, hp);
  assert.equal(g._dmgSourcePos, null);
});

test('Bouclier primordial : sorts de déplacement — la position d\'arrivée compte (Distortion de Chronos)', () => {
  const teams = [TEAMS[0], ['solo_2', 'roam_4', 'mage_4', 'dpt_2', 'support_2']];
  for (const startInCone of [true, false]) {
    const g = newGame({ seed: 8, log: true, setup: { teams, runes: {} } });
    const all = g.players.flatMap(p => p.heroes);
    let k = 2;
    for (const h of all) { while (isWall(k, 28)) k++; h.position = { x: k++, y: 28 }; }
    let spot = null;
    for (let y = 4; y < 26 && !spot; y++) for (let x = 5; x < 20 && !spot; x++) {
      let ok = true;
      for (let i = -4; i <= 4; i++) if (isWall(x + i, y)) ok = false;
      if (ok) spot = { x, y };
    }
    const aegis = g.players[0].heroes[0], chronos = g.players[1].heroes[2];
    assert.equal(chronos.id, 'mage_4');
    aegis.position = { ...spot }; aegis.aegisDir = { dx: 1, dy: 0 };
    // devant (dans le cône) ou derrière : l'échange inverse les positions
    chronos.position = { x: spot.x + (startInCone ? 3 : -3), y: spot.y };
    makeCurrent(g, chronos); chronos.currentMana = 999; chronos.cooldowns = {};
    const hp = aegis.currentHP;
    assert.ok(g.castSpell(chronos.spells.find(s => s.id === 'chronos_q'), { hero: aegis }));
    if (startInCone) assert.ok(aegis.currentHP < hp, 'parti du cône, arrivé derrière : dégâts subis');
    else assert.equal(aegis.currentHP, hp, 'parti de derrière, arrivé dans le cône : bloqué');
    assert.equal(g._aegisDeferred, null);
  }
});

test('Pivot Fracassant : oriente le bouclier ; un ennemi sur la case prend 50 + 0,4 AD (attaque renforcée)', () => {
  const { g, aegis, foes, spell } = setup();
  const up = { x: aegis.position.x, y: aegis.position.y - 1 };
  assert.ok(g.castSpell(spell('aegis_q'), up), 'vers une case vide');
  assert.deepEqual(aegis.aegisDir, { dx: 0, dy: -1 });
  assert.equal(g.castSpell(spell('aegis_q'), up), false, 'une fois par tour (recharge 1)');

  const r = setup();
  const f = r.foes[0];
  f.position = { x: r.aegis.position.x + 1, y: r.aegis.position.y };
  r.aegis.items.push('blue_blade');
  assert.ok(r.g.castSpell(r.spell('aegis_q'), f.position));
  assert.equal(f.maxHP - f.currentHP, Math.floor(50 + 0.4 * r.aegis.ad) + Math.floor(1.2 * 58), 'dégâts + Lame Bleue');
  assert.equal(r.g.autoAttacksUsed, 0, 'attaque de base toujours disponible');
  assert.equal(r.g.getSpellTargets(r.spell('aegis_q')).cells.length, 4);
});

test('Repoussement blindé : 8 cases autour, recul d\'une case (diagonale comprise), bouclier par ennemi touché', () => {
  const { g, aegis, foes, spell } = setup();
  const a = aegis.position;
  const [f1, f2, f3] = foes;
  f1.position = { x: a.x + 1, y: a.y };        // à droite
  f2.position = { x: a.x + 1, y: a.y + 1 };    // en diagonale
  f3.position = { x: a.x + 2, y: a.y };        // hors de portée
  aegis.shield = 0;
  assert.ok(g.castSpell(spell('aegis_w')));
  const dmg = Math.floor(60 + 0.7 * aegis.ad);
  assert.equal(f1.maxHP - f1.currentHP, dmg);
  assert.equal(f2.maxHP - f2.currentHP, dmg);
  assert.equal(f3.currentHP, f3.maxHP);
  assert.deepEqual(f2.position, { x: a.x + 2, y: a.y + 2 }, 'repoussé en diagonale');
  assert.deepEqual(f1.position, { x: a.x + 1, y: a.y }, 'bloqué par f3 derrière lui : ne bouge pas');
  assert.equal(aegis.shield, 2 * Math.floor(50 + 0.05 * aegis.maxHP));
  assert.equal(aegis.shieldTurnsLeft, 3);
});

test('Impact : centre 150 + 0,8 AD + étourdi ; 8 autour et 5 en ligne derrière : 60 + 0,6 AD et −2 PM', () => {
  const { g, aegis, foes, spell } = setup();
  const a = aegis.position;
  const [center, front, behind5, behind6, diag] = foes;
  center.position = { x: a.x + 2, y: a.y };      // visée à 2 cases
  front.position = { x: a.x + 1, y: a.y };       // la case juste devant Aegis (dans le 3×3)
  behind5.position = { x: a.x + 8, y: a.y };     // 5e case derrière le carré
  behind6.position = { x: a.x + 9, y: a.y };     // trop loin
  diag.position = { x: a.x + 3, y: a.y - 1 };    // coin du 3×3
  assert.ok(g.castSpell(spell('aegis_r'), { x: a.x + 2, y: a.y }));
  assert.equal(center.maxHP - center.currentHP, Math.floor(150 + 0.8 * aegis.ad));
  assert.ok(center.statusEffects.some(e => e.type === 'stun'), 'centre étourdi');
  const side = Math.floor(60 + 0.6 * aegis.ad);
  for (const f of [front, behind5, diag]) {
    assert.equal(f.maxHP - f.currentHP, side, f.name);
    assert.ok(f.statusEffects.some(e => e.type === 'slow' && e.pmReduction === 2), `${f.name} ralenti`);
  }
  assert.equal(behind6.currentHP, behind6.maxHP);
  assert.equal(aegis.cooldowns.aegis_r, 10);
});

test('Impact : seulement en ligne droite, à 1 ou 2 cases', () => {
  const { g, aegis, spell } = setup();
  const a = aegis.position;
  const cells = g.getSpellTargets(spell('aegis_r')).cells;
  assert.ok(cells.every(c => (c.x === a.x || c.y === a.y) && g._manhattan(a, c) <= 2 && g._manhattan(a, c) >= 1));
  assert.equal(g.castSpell(spell('aegis_r'), { x: a.x + 1, y: a.y + 1 }), false, 'diagonale refusée');
  assert.ok(g.legalActions().some(x => x.type === 'CAST' && x.spell === 'aegis_r'));
});
