// Loups de Noyala (correctif 2026-12-07, demandé par l'utilisateur) : le loup explose aussi
// après l'échange de Loup et Moi et quand un ennemi arrive à côté de lui / sur sa case.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, isWall } from '../engine/index.js';

function setup() {
  const g = newGame({ seed: 11, setup: {
    teams: [['solo_1', 'roam_4', 'mage_1', 'dpt_1', 'support_3'], ['solo_2', 'roam_2', 'mage_2', 'dpt_2', 'support_1']],
    runes: {},
  } });
  // tous les héros rangés sur la ligne y = 27, loin de la zone de test
  let k = 2;
  g.players.forEach(p => p.heroes.forEach(h => { while (isWall(k, 27)) k++; h.position = { x: k++, y: 27 }; }));
  return { g, noyala: g.players[0].heroes[1], enemy: g.players[1].heroes[0] };
}

// zone de test 3×3 sans mur autour de (cx, cy)
function openSpot() {
  for (let y = 4; y < 22; y++) for (let x = 4; x < 26; x++) {
    let ok = true;
    for (let dx = -2; dx <= 2 && ok; dx++) for (let dy = -2; dy <= 2 && ok; dy++) if (isWall(x + dx, y + dy)) ok = false;
    if (ok) return { x, y };
  }
  throw new Error('pas de zone libre');
}

function addWolf(g, noyala, x, y) {
  g.noyalaWolves.push({ x, y, hp: 100, maxHp: 100, pmLeft: 5, pm: 5, ownerInstanceId: noyala.instanceId,
    playerIdx: noyala.playerIdx, baseDamage: 50, adRatio: 1.0, id: 'wolf_test' });
}

test('Noyala R : le loup échangé explose s\'il arrive à côté d\'un ennemi', () => {
  const { g, noyala, enemy } = setup();
  const c = openSpot();
  g.currentHero = noyala; g.actionsUsed = 0;
  noyala.position = { x: c.x, y: c.y };
  enemy.position = { x: c.x + 1, y: c.y };
  addWolf(g, noyala, c.x - 2, c.y);
  const hp0 = enemy.currentHP;
  assert.ok(g.apply({ type: 'CAST', spell: 'noyala_r', x: c.x - 2, y: c.y }));
  assert.equal(g.noyalaWolves.length, 0, 'le loup est mort');
  assert.equal(hp0 - enemy.currentHP, g._reduceDmg(Math.floor(50 + noyala.ad), 'physical', enemy));
});

test('Loup de Noyala : un ennemi qui arrive à côté du loup (ou dessus) le fait exploser', () => {
  for (const onTop of [false, true]) {
    const { g, noyala, enemy } = setup();
    const c = openSpot();
    addWolf(g, noyala, c.x, c.y);
    g.currentHero = enemy; g.movementLeft = 10; g.actionsUsed = 0;
    enemy.position = { x: c.x + 3, y: c.y };
    const hp0 = enemy.currentHP;
    assert.ok(g.moveHero(onTop ? c.x : c.x + 1, c.y));
    assert.equal(g.noyalaWolves.length, 0, `loup mort (${onTop ? 'sur la case' : 'à côté'})`);
    assert.equal(hp0 - enemy.currentHP, g._reduceDmg(Math.floor(50 + noyala.ad), 'physical', enemy));
  }
});

test('Loup de Noyala : un allié de Noyala à côté ne le fait pas exploser', () => {
  const { g, noyala } = setup();
  const c = openSpot();
  addWolf(g, noyala, c.x, c.y);
  const ally = g.players[0].heroes[0];
  g.currentHero = ally; g.movementLeft = 10; g.actionsUsed = 0;
  ally.position = { x: c.x + 3, y: c.y };
  assert.ok(g.moveHero(c.x + 1, c.y));
  assert.equal(g.noyalaWolves.length, 1);
});
