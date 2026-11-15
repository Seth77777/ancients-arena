// ============================================================
// ENCODAGE DE L'ÉTAT ET DES ACTIONS POUR LE RÉSEAU (AlphaZero)
//
// Point de vue CANONIQUE : toujours celui du camp qui joue. La carte étant symétrique
// gauche/droite (J1 à gauche, J2 à droite), on retourne l'axe x pour le camp 1 : le réseau se
// voit toujours « à gauche ». Les actions sont retournées de la même façon.
//
// État = plans 30×30 (C_PLANES canaux, Float32, ordre [c][y][x]) + vecteur global (G_DIM).
//   Plans statiques (murs, zones, soin) + dynamiques (héros par camp, PV, mana, boucliers,
//   recharges, statuts, pièges, butins, glyphes/zones de sort, loups, cases atteignables du
//   héros courant, carte de menace sur le héros courant).
//   Global : tour, ressources du tour, puis 5 + 5 emplacements de héros (moi d'abord) :
//   présent, vivant, rôle (one-hot), stats normalisées, position, sorts prêts, objets.
//
// Actions = indices dans une politique factorisée de taille POLICY_SIZE :
//   [0]                       END_TURN
//   [1 .. 900]                MOVE_TO(case)
//   [901 .. 1800]             ATTACK(case de la cible)
//   [1801 .. 1800+4·900]      CAST(sort k, case)  — case visée, ou case de la cible, ou la
//                             sienne pour un sort sans cible ; la direction éventuelle (poussée)
//                             partage l'indice (prior réparti entre les variantes)
//   ensuite                   WOLF_MOVE(case), BUY(objet), SELL(objet)
// Le masque = indices des actions légales ; plusieurs actions peuvent partager un indice.
// ============================================================

import { MAP_SIZE, WALL_GRID, ZONES, HEAL_ZONE_CELL_SET, EQUIPMENT } from '../../engine/index.js';
import { ThreatModel } from '../eval/threat.js';

export const N = MAP_SIZE, CELLS = N * N;
export const ITEM_IDS = Object.keys(EQUIPMENT).sort();
const ITEM_IDX = new Map(ITEM_IDS.map((id, i) => [id, i]));
export const ROLES = ['solo', 'roam', 'mage', 'dpt', 'support'];
export const MAX_SPELLS = 4;

// ── Disposition de la politique ──
export const P_END = 0;
export const P_MOVE = 1;
export const P_ATTACK = P_MOVE + CELLS;
export const P_CAST = P_ATTACK + CELLS;
export const P_WOLF = P_CAST + MAX_SPELLS * CELLS;
export const P_BUY = P_WOLF + CELLS;
export const P_SELL = P_BUY + ITEM_IDS.length;
export const POLICY_SIZE = P_SELL + ITEM_IDS.length;

// ── Canaux des plans ──
export const PLANES = [
  'wall', 'zoneGold', 'heal',                       // statiques
  'myHero', 'enHero', 'current',                    // présence
  'myHp', 'enHp', 'myMana', 'enMana', 'myShield', 'enShield',
  'myReady', 'enReady', 'myCC', 'enCC',            // sorts prêts, contrôle (stun/root/slow)
  'myTrap', 'enTrap', 'brown', 'hazardMine', 'hazardEnemy', 'myWolf', 'enWolf',
  'reach', 'threat',
];
export const C_PLANES = PLANES.length;
const PI = Object.fromEntries(PLANES.map((p, i) => [p, i]));
export const STATIC_PLANES = 3;

const HERO_DIM = 2 + ROLES.length + 14 + MAX_SPELLS + 2; // présent, vivant, rôle, stats, sorts, objets
export const G_BASE = 8;
export const G_DIM = G_BASE + 10 * HERO_DIM;

// Plans statiques (indépendants du camp : carte symétrique)
const STATIC = (() => {
  const s = new Float32Array(STATIC_PLANES * CELLS);
  for (let i = 0; i < CELLS; i++) s[i] = WALL_GRID[i];
  for (const z of ZONES) for (const c of z.cells) s[CELLS + c.y * N + c.x] = (z.id === 'S' ? 700 : 500) / 700;
  for (const k of HEAL_ZONE_CELL_SET) { const [x, y] = k.split(',').map(Number); s[2 * CELLS + y * N + x] = 1; }
  return s;
})();

/** x canonique (retourné pour le camp 1). */
export const cx = (x, me) => (me === 1 ? N - 1 - x : x);
export const cellIndex = (x, y, me) => y * N + cx(x, me);

const threatModel = new ThreatModel();

/**
 * Encode l'état du point de vue du camp qui joue.
 * @returns {{ planes: Float32Array, global: Float32Array, me: number }}
 */
export function encodeState(s) {
  const me = Math.max(0, s.currentPlayer());
  const planes = new Float32Array(C_PLANES * CELLS);
  planes.set(STATIC, 0);
  const put = (plane, x, y, v) => { planes[PI[plane] * CELLS + cellIndex(x, y, me)] = v; };
  const cur = s.currentHero;
  for (const p of s.players) for (const h of p.heroes) {
    if (!h || !h.isAlive || !h.position) continue;
    const mine = h.playerIdx === me;
    const { x, y } = h.position;
    put(mine ? 'myHero' : 'enHero', x, y, 1);
    put(mine ? 'myHp' : 'enHp', x, y, h.currentHP / h.maxHP);
    put(mine ? 'myMana' : 'enMana', x, y, h.maxMana ? h.currentMana / h.maxMana : 0);
    put(mine ? 'myShield' : 'enShield', x, y, Math.min(2, (h.shield || 0) / h.maxHP));
    const ready = h.spells.filter(sp => !(h.cooldowns[sp.id] > 0)).length / Math.max(1, h.spells.length);
    put(mine ? 'myReady' : 'enReady', x, y, ready);
    const cc = (h.rootTurns > 0 ? 0.5 : 0) + ((h.statusEffects || []).some(e => e.type === 'stun') ? 0.5 : 0)
      + ((h.statusEffects || []).some(e => e.type === 'slow') ? 0.25 : 0);
    put(mine ? 'myCC' : 'enCC', x, y, Math.min(1, cc));
    if (h === cur) put('current', x, y, 1);
  }
  for (const t of s.traps) put(t.playerIdx === me ? 'myTrap' : 'enTrap', t.x, t.y, 1);
  for (const b of s.brownSpots) put('brown', b.x, b.y, 1);
  for (const w of s.noyalaWolves || []) put(w.playerIdx === me ? 'myWolf' : 'enWolf', w.x, w.y, 1);
  const hazard = (list, getOwner, cellsOf) => {
    for (const z of list) {
      const owner = getOwner(z);
      const plane = owner === me ? 'hazardMine' : 'hazardEnemy';
      for (const c of cellsOf(z)) if (c.x >= 0 && c.x < N && c.y >= 0 && c.y < N) put(plane, c.x, c.y, 1);
    }
  };
  hazard(s.glyphs, g => g.playerIdx, g => g.cells || []);
  const diamond = (cx0, cy0, r) => { const out = []; for (let dx = -r; dx <= r; dx++) for (let dy = -(r - Math.abs(dx)); dy <= r - Math.abs(dx); dy++) out.push({ x: cx0 + dx, y: cy0 + dy }); return out; };
  hazard(s.bombZones, z => z.caster?.playerIdx, z => diamond(z.cx, z.cy, z.radius || 2));
  hazard(s.amourFouZones, z => z.caster?.playerIdx, z => diamond(z.cx, z.cy, z.size || 2));
  if (cur && cur.position && s.phase === 'playing') {
    for (const c of s.getReachableCells()) put('reach', c.x, c.y, 1);
    // menace sur le héros courant, en fraction de ses PV (bornée à 2)
    const m = threatModel.map(s, cur);
    const hp = Math.max(1, cur.currentHP + (cur.shield || 0));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = m[y * N + x];
      if (v > 0) planes[PI.threat * CELLS + cellIndex(x, y, me)] = Math.min(2, v / hp);
    }
  }

  const global = new Float32Array(G_DIM);
  global[0] = s.globalTurn / 100;
  global[1] = (s.movementLeft || 0) / 8;
  global[2] = (s.actionsUsed || 0) / 30;
  global[3] = (s.autoAttacksUsed || 0) / 3;
  global[4] = s.canBuy ? 1 : 0;
  global[5] = cur ? cur.gold / 5000 : 0;
  global[6] = cur ? cur.slotIdx / 4 : 0;
  global[7] = me;
  let o = G_BASE;
  for (const side of [me, 1 - me]) {
    for (let slot = 0; slot < 5; slot++) {
      const h = s.players[side].heroes[slot];
      if (h) {
        global[o] = 1; global[o + 1] = h.isAlive ? 1 : 0;
        const r = ROLES.indexOf(h.roleId); if (r >= 0) global[o + 2 + r] = 1;
        const b = o + 2 + ROLES.length;
        const st = [h.currentHP / 5000, h.maxHP / 5000, h.currentMana / 2000, h.ad / 300, h.ap / 300, h.armor / 100, h.mr / 100,
          h.pm / 8, h.po / 8, (h.critChance || 0) / 100, h.gold / 5000, h.items.length / 6,
          h.position ? cx(h.position.x, me) / N : -1, h.position ? h.position.y / N : -1];
        for (let k = 0; k < st.length; k++) global[b + k] = st[k];
        for (let k = 0; k < MAX_SPELLS; k++) {
          const sp = h.spells[k];
          global[b + 14 + k] = sp ? 1 / (1 + (h.cooldowns[sp.id] || 0)) : 0;
        }
        global[b + 14 + MAX_SPELLS] = (h.totalGoldEarned || 0) / 50000;
        global[b + 15 + MAX_SPELLS] = h === cur ? 1 : 0;
      }
      o += HERO_DIM;
    }
  }
  return { planes, global, me };
}

function heroById(s, id) {
  for (const p of s.players) for (const h of p.heroes) if (h && h.instanceId === id) return h;
  return null;
}

/** Indice de politique d'une action (point de vue canonique `me`), ou -1 si non représentable. */
export function actionIndex(s, a, me) {
  switch (a.type) {
    case 'END_TURN': return P_END;
    case 'MOVE_TO': return P_MOVE + cellIndex(a.x, a.y, me);
    case 'ATTACK': { const t = heroById(s, a.target); return t?.position ? P_ATTACK + cellIndex(t.position.x, t.position.y, me) : -1; }
    case 'WOLF_MOVE': return P_WOLF + cellIndex(a.x, a.y, me);
    case 'BUY': return ITEM_IDX.has(a.item) ? P_BUY + ITEM_IDX.get(a.item) : -1;
    case 'SELL': return ITEM_IDX.has(a.item) ? P_SELL + ITEM_IDX.get(a.item) : -1;
    case 'CAST': {
      const h = s.currentHero;
      const k = h.spells.findIndex(sp => sp.id === a.spell);
      if (k < 0 || k >= MAX_SPELLS) return -1;
      let x, y;
      if (a.x !== undefined) { x = a.x; y = a.y; }
      else if (a.target !== undefined) { const t = heroById(s, a.target); if (!t?.position) return -1; x = t.position.x; y = t.position.y; }
      else { x = h.position.x; y = h.position.y; }
      if (x < 0 || x >= N || y < 0 || y >= N) return -1;
      return P_CAST + k * CELLS + cellIndex(x, y, me);
    }
  }
  return -1;
}
