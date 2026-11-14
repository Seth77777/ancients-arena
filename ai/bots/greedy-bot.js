// ============================================================
// GreedyBot — heuristique simple, une décision à la fois (aucune anticipation)
//
// À chaque appel, dans cet ordre :
//  1. Shop (début de tour) : achète l'objet le plus cher qu'il peut s'offrir.
//  2. Offensive : essaie chaque attaque / sort sur un clone et garde le meilleur score
//     (dégâts infligés, pondérés vers la cible la plus faible, gros bonus de kill, soins et
//     boucliers sur les alliés, pénalité sur les dégâts subis par son camp).
//  3. Rapprochement : s'il lui reste de quoi frapper mais aucune cible, se déplace pour mettre
//     la cible la plus faible à portée.
//  4. Placement : finit son tour dans la zone de gold la plus rentable (ou va se soigner si ses
//     PV sont bas), puis END_TURN.
// Draft : aléatoire (commun aux bots de référence, voir ai/bot.js).
// ============================================================

import { Bot, randomDraftAction, END_TURN } from '../bot.js';
import { EQUIPMENT, ZONES, inZone, HEAL_ZONE_CELL_SET } from '../../engine/index.js';

// Paramètres de l'heuristique (modifiables via le constructeur)
const DEFAULTS = {
  killBonus: 500,          // valeur d'un kill (en PV équivalents)
  weakTargetBonus: 1.0,    // dégâts × (1 + bonus × PV manquants en %) : préfère achever
  allyHealWeight: 0.5,     // valeur d'un PV soigné sur un allié
  allyShieldWeight: 0.3,
  allyLossWeight: 1.0,     // pénalité des PV perdus par son camp (sorts qui coûtent des PV...)
  lowHpRetreat: 0.3,       // sous ce % de PV : va finir son tour dans une zone de soin
  evalCellRadius: 4,       // sorts sur case : n'évalue que les cases proches d'un héros
  maxReach: 10,            // portée max considérée pour le rapprochement
  huntRadius: 12,          // chasse l'ennemi le plus faible s'il est à moins de N cases...
  huntFromTurn: 25,        // ...et toujours à partir de ce tour global (sinon : zone de gold)
};

export class GreedyBot extends Bot {
  constructor(opts = {}) {
    super({ name: 'greedy', ...opts });
    // Paramètres : défauts, puis ceux passés directement (ex. "greedy:killBonus=800"), puis opts.params
    const direct = Object.fromEntries(Object.keys(DEFAULTS).filter(k => k in opts).map(k => [k, opts[k]]));
    this.p = { ...DEFAULTS, ...direct, ...(opts.params || {}) };
  }

  chooseAction(state) {
    if (state.phase === 'draft') return randomDraftAction(state, this.rng);
    const hero = state.currentHero;
    const acts = state.legalActions({ excludeGeneric: true });

    // 1. Shop : l'objet le plus cher abordable (hors consommables)
    if (state.canBuy) {
      let best = null, bestCost = 0;
      for (const a of acts) {
        if (a.type !== 'BUY') continue;
        const it = EQUIPMENT[a.item];
        if (it.consumable) continue;
        const v = it.totalCost || it.combineCost || 0;
        if (v > bestCost) { bestCost = v; best = a; }
      }
      if (best) return best;
    }

    // 2. Meilleure action offensive / de soutien immédiate
    const before = snapshot(state);
    let bestA = null, bestS = 0;
    for (const a of acts) {
      if (a.type !== 'ATTACK' && a.type !== 'CAST') continue;
      if (a.type === 'CAST' && a.x !== undefined && !nearAnyHero(state, a.x, a.y, this.p.evalCellRadius)) continue;
      const c = state.clone();
      if (!c.apply(a, { trusted: true })) continue;
      const s = this.score(before, snapshot(c), hero.playerIdx);
      if (s > bestS) { bestS = s; bestA = a; }
    }
    if (bestA) return bestA;

    const moves = acts.filter(a => a.type === 'MOVE_TO');
    if (moves.length) {
      // 3. Rapprochement vers la cible la plus faible, s'il reste de quoi frapper
      const reach = this.offensiveReach(state, hero);
      if (reach > 0) {
        const m = this.approachMove(state, hero, moves, reach);
        if (m) return m;
      }
      // 4. Placement de fin de tour : soin si PV bas, chasse si un ennemi est proche (ou en fin
      //    de partie), sinon zone de gold
      const m = this.huntMove(state, hero, moves) || this.positionMove(state, hero, moves);
      if (m) return m;
    }
    return END_TURN;
  }

  /** Score d'une transition (avant → après) du point de vue du camp `me`. */
  score(before, after, me) {
    const p = this.p;
    let s = 0;
    for (const [id, b] of before) {
      const a = after.get(id);
      if (b.side !== me) {
        const loss = (b.hp - a.hp) + 0.5 * Math.max(0, b.shield - a.shield);
        if (loss > 0) s += loss * (1 + p.weakTargetBonus * (1 - b.hp / b.maxHP));
        if (b.alive && !a.alive) s += p.killBonus;
      } else {
        const d = a.hp - b.hp;
        if (d > 0) s += p.allyHealWeight * d; else s += p.allyLossWeight * d;
        const ds = a.shield - b.shield;
        if (ds > 0) s += p.allyShieldWeight * ds;
        if (b.alive && !a.alive) s -= p.killBonus;
      }
    }
    return s;
  }

  /** Portée utile restante (attaque de base disponible, sorts offensifs prêts). 0 = plus rien. */
  offensiveReach(state, hero) {
    let r = 0;
    if (state.autoAttacksUsed < state.autoAttacksAllowed) r = hero.po;
    for (const sp of hero.spells) {
      if (!sp.damageType || (hero.cooldowns[sp.id] || 0) > 0 || hero.currentMana < sp.manaCost) continue;
      if (state.spellsUsed[sp.id]) continue;
      r = Math.max(r, Math.min(sp.range || 0, this.p.maxReach));
    }
    return r;
  }

  /** Déplacement qui met à portée la cible la plus faible (à PV restants égaux : le plus court). */
  approachMove(state, hero, moves, reach) {
    const enemies = state._getEnemies(hero.playerIdx).filter(e => e.position);
    if (!enemies.length) return null;
    const pos = hero.position;
    // Déjà à portée de quelqu'un sans pouvoir frapper (ligne de vue...) : on bouge quand même
    let best = null, bestKey = null;
    for (const m of moves) {
      for (const e of enemies) {
        const d = Math.abs(e.position.x - m.x) + Math.abs(e.position.y - m.y);
        if (d > reach) continue;
        const key = [e.currentHP / e.maxHP, Math.abs(m.x - pos.x) + Math.abs(m.y - pos.y)];
        if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) { bestKey = key; best = m; }
      }
    }
    return best;
  }

  /** Marche vers l'ennemi le plus faible s'il est proche (ou à partir de huntFromTurn). */
  huntMove(state, hero, moves) {
    if (hero.currentHP / hero.maxHP < this.p.lowHpRetreat) return null;
    const pos = hero.position;
    const enemies = state._getEnemies(hero.playerIdx).filter(e => e.position);
    const late = state.globalTurn >= this.p.huntFromTurn;
    let target = null, tk = null;
    for (const e of enemies) {
      const d = Math.abs(e.position.x - pos.x) + Math.abs(e.position.y - pos.y);
      if (!late && d > this.p.huntRadius) continue;
      const k = [e.currentHP / e.maxHP, d];
      if (!tk || k[0] < tk[0] || (k[0] === tk[0] && k[1] < tk[1])) { tk = k; target = e; }
    }
    if (!target) return null;
    // case adjacente à la cible la plus proche possible (jamais la case de la cible elle-même)
    const t = target.position;
    return moveToward(moves, pos, [t], () => false);
  }

  /** Fin de tour : zone de soin si PV bas, sinon zone de gold la plus rentable. */
  positionMove(state, hero, moves) {
    const pos = hero.position;
    if (hero.currentHP / hero.maxHP < this.p.lowHpRetreat && !(hero.healZoneCooldown > 0)) {
      if (HEAL_ZONE_CELL_SET.has(`${pos.x},${pos.y}`)) return null;
      return moveToward(moves, pos, healCells(), c => HEAL_ZONE_CELL_SET.has(`${c.x},${c.y}`));
    }
    // Valeur d'une zone = son or / (héros déjà présents + moi)
    let bestZone = null, bestVal = -1;
    for (const z of ZONES) {
      const gold = z.id === 'S' ? 700 : 500;
      let present = 0;
      for (const p of state.players) for (const h of p.heroes) if (h !== hero && h.isAlive && h.position && inZone(z, h.position)) present++;
      const dist = Math.min(...z.cells.map(c => Math.abs(c.x - pos.x) + Math.abs(c.y - pos.y)));
      const val = gold / (present + 1) / (1 + dist / 10);
      if (val > bestVal) { bestVal = val; bestZone = z; }
    }
    if (!bestZone || inZone(bestZone, pos)) return null;
    return moveToward(moves, pos, bestZone.cells, c => inZone(bestZone, c));
  }
}

// ── Outils ───────────────────────────────────────────────────────────────────────────────

function snapshot(state) {
  const m = new Map();
  for (const p of state.players) for (const h of p.heroes) {
    m.set(h.instanceId, { side: h.playerIdx, hp: h.currentHP, maxHP: h.maxHP, shield: h.shield || 0, alive: h.isAlive });
  }
  return m;
}

function nearAnyHero(state, x, y, r) {
  for (const p of state.players) for (const h of p.heroes) {
    if (h.isAlive && h.position && Math.abs(h.position.x - x) + Math.abs(h.position.y - y) <= r) return true;
  }
  return false;
}

let _healCells = null;
function healCells() {
  return (_healCells ??= [...HEAL_ZONE_CELL_SET].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; }));
}

/**
 * Déplacement vers un ensemble de cases cibles : une case cible atteignable si possible
 * (la plus proche), sinon la case atteignable qui rapproche le plus (seulement si elle
 * rapproche strictement : pas de déplacement inutile).
 */
function moveToward(moves, pos, targets, isTarget) {
  let inTarget = null, inD = Infinity;
  for (const m of moves) {
    if (!isTarget(m)) continue;
    const d = Math.abs(m.x - pos.x) + Math.abs(m.y - pos.y);
    if (d < inD) { inD = d; inTarget = m; }
  }
  if (inTarget) return inTarget;
  const distTo = c => { let b = Infinity; for (const t of targets) { const d = Math.abs(t.x - c.x) + Math.abs(t.y - c.y); if (d < b) b = d; } return b; };
  const cur = distTo(pos);
  let best = null, bestD = cur;
  for (const m of moves) { const d = distTo(m); if (d < bestD) { bestD = d; best = m; } }
  return best;
}
