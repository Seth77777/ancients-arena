// ============================================================
// CARTE DE MENACE — dégâts que l'ennemi peut infliger au PROCHAIN tour sur chaque case
//
// Pour chaque ennemi vivant :
//  - distance de marche depuis sa position (8 directions, orthogonal 1 / diagonal 2 comme les
//    règles, murs bloquants, héros ignorés) ;
//  - liste de ses attaques disponibles à son prochain tour (recharge, mana, ordre de jeu) avec
//    leurs dégâts RÉELS contre la cible considérée (formules du moteur : _calcSpellDmg,
//    _reduceDmg → résistances, pénétrations) et leur portée ;
//  - une case est menacée par une attaque de portée r si distance ≤ PM + r. Sans obstacle, le
//    coût diagonal 2 rend ce test égal à la distance de Manhattan (celle des portées).
// Approximations assumées : ligne de vue ignorée (prudent), ralentissements ignorés.
// ============================================================

import { MAP_SIZE, WALL_GRID, AA_AD_RATIO } from '../../engine/index.js';

const N = MAP_SIZE, N2 = N * N, FAR = 0x7fff;
const NB = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) NB.push([dx, dy, dx && dy ? 2 : 1]);

/** Distances de marche depuis (x, y), plafonnées à maxDist (au-delà : FAR). */
export function walkDistances(x, y, maxDist) {
  const d = new Int16Array(N2).fill(FAR);
  const start = y * N + x;
  d[start] = 0;
  const buckets = [[start]];
  for (let c = 0; c <= maxDist; c++) {
    const b = buckets[c];
    if (!b) continue;
    for (let k = 0; k < b.length; k++) {
      const i = b[k];
      if (d[i] !== c) continue;
      const cx = i % N, cy = (i - cx) / N;
      for (let t = 0; t < 8; t++) {
        const nx = cx + NB[t][0], ny = cy + NB[t][1];
        if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
        const j = ny * N + nx;
        if (WALL_GRID[j] === 1) continue;
        const nc = c + NB[t][2];
        if (nc <= maxDist && nc < d[j]) { d[j] = nc; (buckets[nc] ??= []).push(j); }
      }
    }
  }
  return d;
}

const MAX_RANGE = 14; // portée prise en compte au-delà de laquelle un sort est « global »

/**
 * Attaques qu'un ennemi pourra lancer à son prochain tour contre `target`.
 * @returns {{ pm, list: Array<{ range, dmg }> }}
 */
export function enemyAttacks(state, enemy, target) {
  // Joue-t-il encore pendant CE tour global (après le héros courant) ?
  const myIdx = state.heroTurnIndex;
  const hisIdx = enemy.slotIdx * 2 + enemy.playerIdx;
  const sameRound = hisIdx > myIdx;
  const cdOk = cd => (cd || 0) <= (sameRound ? 0 : 1);
  let mana = enemy.currentMana + (sameRound ? 0 : Math.floor(enemy.manaRegen || 0));
  const list = [];
  // Sorts offensifs disponibles, du plus rentable au moins rentable, dans la limite du mana
  const spells = [];
  for (const sp of enemy.spells) {
    if (!sp.damageType || !cdOk(enemy.cooldowns[sp.id])) continue;
    const dmg = state._calcSpellDmg(enemy, sp, target);
    if (dmg > 0) spells.push({ sp, dmg });
  }
  spells.sort((a, b) => b.dmg / Math.max(1, b.sp.manaCost) - a.dmg / Math.max(1, a.sp.manaCost));
  for (const { sp, dmg } of spells) {
    if (sp.manaCost > mana) continue;
    mana -= sp.manaCost;
    const range = sp.targetAll || sp.range >= 50 ? 999 : Math.min(sp.range || 1, MAX_RANGE);
    list.push({ range, dmg });
  }
  // Attaques de base (0,25 × AD, critique en espérance)
  const crit = Math.min(100, enemy.critChance || 0) / 100;
  const critMult = enemy.items.includes('lame_d_infini') ? 3.9 : 3;   // = _aaCritMult (1.7.0), sans Faëna
  const aaRaw = Math.floor(enemy.ad * AA_AD_RATIO * (1 + crit * (critMult - 1)));
  const aa = state._reduceDmg(aaRaw, 'physical', target);
  const nAA = 1 + (enemy.extraAutoAttacks || 0);
  if (aa > 0) list.push({ range: enemy.po || 1, dmg: aa * nAA });
  return { pm: enemy.pm, list };
}

/**
 * Évaluateur de menace pour un état : met en cache les distances de marche de chaque ennemi
 * (clé = héros + position + PM), réutilisables d'un état à l'autre pendant une recherche.
 */
export class ThreatModel {
  constructor() { this.distCache = new Map(); }

  _dist(e, maxDist) {
    const key = `${e.instanceId}@${e.position.x},${e.position.y}/${maxDist}`;
    let d = this.distCache.get(key);
    if (!d) {
      d = walkDistances(e.position.x, e.position.y, maxDist);
      if (this.distCache.size > 2000) this.distCache.clear();
      this.distCache.set(key, d);
    }
    return d;
  }

  /** Dégâts attendus au prochain tour sur `target` s'il se tient en (x, y). */
  threatAt(state, target, x, y) {
    let total = 0;
    const idx = y * N + x;
    for (const e of state.players[1 - target.playerIdx].heroes) {
      if (!e.isAlive || !e.position) continue;
      const { pm, list } = enemyAttacks(state, e, target);
      if (!list.length) continue;
      const d = this._dist(e, pm + MAX_RANGE)[idx];
      for (const a of list) if (a.range >= 999 || d <= pm + a.range) total += a.dmg;
    }
    return total;
  }

  /** Carte complète (Float32Array de N×N) pour `target` — utilisée par le Labo IA / l'élagage. */
  map(state, target) {
    const m = new Float32Array(N2);
    for (const e of state.players[1 - target.playerIdx].heroes) {
      if (!e.isAlive || !e.position) continue;
      const { pm, list } = enemyAttacks(state, e, target);
      if (!list.length) continue;
      const d = this._dist(e, pm + MAX_RANGE);
      for (let i = 0; i < N2; i++) {
        const di = d[i];
        let s = 0;
        for (const a of list) if (a.range >= 999 || di <= pm + a.range) s += a.dmg;
        m[i] += s;
      }
    }
    return m;
  }
}
