// ============================================================
// PLANIFICATEUR DE TOUR — beam search sur le tour complet du héros courant
//
// Un « plan » = suite d'actions (achats, déplacements, attaques, sorts) terminée par END_TURN.
//  - Élagage des actions candidates à chaque nœud (destinations utiles, sorts proches d'une
//    cible, meilleurs achats) — paramétrable, voir DEFAULT_PLANNER.
//  - Les états identiques sont fusionnés (signature rapide de l'état) : la première
//    occurrence, donc le plan le plus COURT, est conservée → pas de déplacements inutiles.
//  - Évaluation en fin de tour uniquement (valeur « si je termine mon tour ici »).
//    À valeur égale, le plan le plus court gagne.
//  - Aléatoire : la recherche se fait sur un clone dont le RNG est re-tiré (pas de lecture des
//    futurs coups critiques de la vraie partie).
// ============================================================

import { Rng, EQUIPMENT, ZONES, inZone, HEAL_ZONE_CELL_SET } from '../../engine/index.js';
import { Evaluator } from '../eval/evaluate.js';
import { ItemAdvisor } from '../eval/items.js';

export const DEFAULT_PLANNER = {
  beamWidth: 6,         // nœuds conservés par profondeur
  maxDepth: 8,          // actions max avant END_TURN
  timeBudgetMs: 150,    // budget par plan (si la décision n'en fournit pas)
  // Élagage des destinations de déplacement
  movesAttack: 5,       // cases d'où une cible est à portée (les moins menacées)
  movesZone: 3,         // cases de zone de gold (les moins menacées)
  movesSafe: 3,         // cases les moins menacées
  movesAlly: 2,         // cases les plus proches d'un allié
  movesAdvance: 2,      // cases qui rapprochent le plus de l'ennemi le plus faible
  movesHeal: 2,         // cases de zone de soin (si PV bas)
  lowHp: 0.6,           // sous ce % de PV, les cases de zone de soin sont proposées
  // Élagage des sorts / achats
  castCellRadius: 3,    // sorts sur case : seulement à ≤ N cases d'un héros
  buyTop: 2,            // achats : les N meilleurs objets abordables
  buyRule: 'advisor',   // 'advisor' (ai/eval/items.js) ou 'cost' (le plus cher, comme GreedyBot)
  epsilon: 1e-6,        // écart minimal pour préférer un plan plus long
};

/** Signature rapide d'un état pendant un tour (fusion des états identiques). */
export function turnSignature(s) {
  let h = 0x811c9dc5;
  const mix = v => { h = Math.imul(h ^ (v | 0), 0x01000193); };
  for (const p of s.players) for (const x of p.heroes) {
    mix(x.isAlive ? 1 : 0);
    if (x.position) { mix(x.position.x); mix(x.position.y); } else mix(-1);
    mix(x.currentHP); mix(x.shield || 0); mix(x.currentMana); mix(x.gold); mix(x.items.length);
    mix((x.statusEffects || []).length); mix((x.dots || []).length);
    for (const k in x.cooldowns) mix(x.cooldowns[k]);
  }
  mix(s.movementLeft); mix(s.actionsUsed); mix(s.autoAttacksUsed); mix(s.autoAttacksAllowed); mix(s.canBuy ? 1 : 0);
  for (const k in s.spellsUsed) { mix(k.length); mix(s.spellsUsed[k] === true ? 1 : s.spellsUsed[k] | 0); }
  mix(s.traps.length); mix(s.glyphs.length); mix(s.brownSpots.length); mix((s.noyalaWolves || []).length);
  for (const w of s.noyalaWolves || []) { mix(w.x); mix(w.y); }
  mix(s.currentHero ? s.currentHero.slotIdx * 2 + s.currentHero.playerIdx : -1);
  return h >>> 0;
}

export class TurnPlanner {
  constructor(opts = {}) {
    this.p = { ...DEFAULT_PLANNER, ...(opts.planner || {}) };
    this.evaluator = opts.evaluator || new Evaluator(opts.weights);
    this.advisor = opts.advisor || new ItemAdvisor();
    this.rng = opts.rng || new Rng(12345);
    this.lastStats = null;
  }

  /**
   * Meilleur plan pour le tour du héros courant.
   * @param {object} [o]
   * @param {number} [o.timeBudgetMs]
   * @param {number} [o.topK=0]        si > 0 : renvoie aussi `alternatives`, les K meilleurs plans
   *                                   menant à des cases de fin de tour DIFFÉRENTES (diversité)
   * @param {boolean} [o.reroll=true]  re-tirer le RNG du clone (false : l'appelant l'a déjà fait)
   * @returns {{ actions: object[], value, nodes, depth, ms, alternatives? }}
   */
  plan(state, { timeBudgetMs, topK = 0, reroll = true } = {}) {
    const t0 = performance.now();
    const budget = timeBudgetMs ?? this.p.timeBudgetMs;
    const deadline = t0 + budget;
    const me = state.currentPlayer();
    const hero = state.currentHero;
    const root = state.clone();
    if (reroll) root.rng = new Rng(this.rng.int(0x7fffffff)); // aléatoire re-tiré : pas d'information future
    const ev = s => this.evaluator.evaluate(s, me);

    // Meilleur plan par case de fin de tour (pour topK)
    const byCell = topK > 0 ? new Map() : null;
    const record = (s, actions, value) => {
      if (!byCell) return;
      const h = s.players[hero.playerIdx].heroes[hero.slotIdx];
      const k = h.position ? h.position.y * 64 + h.position.x : -1;
      const cur = byCell.get(k);
      if (!cur || value > cur.value + this.p.epsilon) byCell.set(k, { actions, value });
    };

    let best = { actions: [], sigs: [], value: ev(root) };
    record(root, [], best.value);
    let beam = [{ s: root, actions: [], sigs: [] }];
    const seen = new Set([turnSignature(root)]);
    let nodes = 1, depth = 0, timeUp = false;

    for (depth = 1; depth <= this.p.maxDepth && beam.length && !timeUp; depth++) {
      const children = [];
      for (const node of beam) {
        for (const a of this.candidates(node.s, hero)) {
          if (performance.now() > deadline) { timeUp = true; break; }
          const c = node.s.clone();
          if (!c.apply(a, { trusted: true })) continue;
          nodes++;
          const sig = turnSignature(c);
          if (seen.has(sig)) continue;  // état déjà atteint par un plan au moins aussi court
          seen.add(sig);
          const actions = [...node.actions, a];
          const sigs = [...node.sigs, sig];
          const value = ev(c);
          // À valeur égale, on garde le plan déjà trouvé (plus court)
          if (value > best.value + this.p.epsilon) best = { actions, sigs, value };
          record(c, actions, value);
          // Le tour du héros s'est terminé (mort, fin de partie...) : pas d'extension
          if (c.isTerminal() || c.currentHero !== c.players[hero.playerIdx].heroes[hero.slotIdx]) continue;
          children.push({ s: c, actions, sigs, value });
        }
        if (timeUp) break;
      }
      children.sort((x, y) => y.value - x.value);
      beam = children.slice(0, this.p.beamWidth);
    }
    const plan = [...best.actions];
    if (!plan.length || plan[plan.length - 1].type !== 'END_TURN') plan.push({ type: 'END_TURN' });
    this.lastStats = { value: best.value, nodes, depth: depth - 1, ms: performance.now() - t0 };
    // sigs[i] = signature attendue APRÈS actions[i] (permet de détecter un écart à l'exécution)
    const res = { actions: plan, sigs: best.sigs, ...this.lastStats };
    if (byCell) {
      const endTurn = a => (a.length && a[a.length - 1].type === 'END_TURN') ? a : [...a, { type: 'END_TURN' }];
      res.alternatives = [...byCell.values()].sort((x, y) => y.value - x.value).slice(0, topK)
        .map(x => ({ actions: endTurn(x.actions), value: x.value }));
    }
    return res;
  }

  /** Actions candidates (élaguées) depuis l'état s, pour le héros du plan. */
  candidates(s, hero) {
    const p = this.p;
    const h = s.currentHero;
    if (!h || h.instanceId !== hero.instanceId) return [];
    const acts = s.legalActions({ excludeGeneric: true });
    const out = [];
    const buys = [];
    const moves = [];
    const enemyPos = [], allyPos = [];
    for (const pl of s.players) for (const x of pl.heroes) {
      if (x.isAlive && x.position) (x.playerIdx === h.playerIdx ? allyPos : enemyPos).push(x.position);
    }
    const near = (list, a) => list.some(q => Math.abs(q.x - a.x) + Math.abs(q.y - a.y) <= p.castCellRadius);
    const spellById = new Map(h.spells.map(sp => [sp.id, sp]));
    for (const a of acts) {
      switch (a.type) {
        case 'BUY': {
          const it = EQUIPMENT[a.item];
          if (!it.consumable) buys.push([it.totalCost || 0, a]);
          break;
        }
        case 'ATTACK': out.push(a); break;
        case 'CAST':
          // Sort sur case : offensif → près d'un ennemi ; soutien → près d'un allié
          if (a.x !== undefined) {
            const sp = spellById.get(a.spell);
            const ok = sp && sp.damageType ? near(enemyPos, a) : (near(allyPos, a) || near(enemyPos, a));
            if (!ok) break;
          }
          out.push(a);
          break;
        case 'MOVE_TO': moves.push(a); break;
        // END_TURN : implicite (chaque nœud est évalué « comme si le tour finissait ici ») ;
        // SELL / WOLF_MOVE : non explorés par le planificateur
      }
    }
    if (buys.length) {
      if (p.buyRule === 'cost') {
        buys.sort((x, y) => y[0] - x[0]);
        for (let i = 0; i < Math.min(p.buyTop, buys.length); i++) out.push(buys[i][1]);
      } else {
        // Conseiller d'achat : objets les plus utiles POUR CE héros contre CETTE équipe
        for (const b of this.advisor.best(s, buys.map(x => x[1]), p.buyTop)) out.push(b);
      }
    }
    if (moves.length) for (const m of this.pruneMoves(s, h, moves)) out.push(m);
    return out;
  }

  /** Élagage des destinations : cases utiles seulement (voir DEFAULT_PLANNER). */
  pruneMoves(s, h, moves) {
    const p = this.p;
    const T = this.evaluator.threat;
    const threat = new Map();
    const th = m => {
      const k = m.y * 64 + m.x;
      let t = threat.get(k);
      if (t === undefined) { t = T.threatAt(s, h, m.x, m.y); threat.set(k, t); }
      return t;
    };
    const keep = new Map();
    const take = (list, n) => { for (let i = 0, c = 0; i < list.length && c < n; i++) { const k = list[i].y * 64 + list[i].x; if (!keep.has(k)) { keep.set(k, list[i]); c++; } } };
    const byThreat = arr => arr.slice().sort((a, b) => th(a) - th(b));
    const enemies = s._getEnemies(h.playerIdx).filter(e => e.position);
    const allies = s._getAllies(h.playerIdx).filter(a => a !== h && a.position);

    // portée offensive restante
    let reach = s.autoAttacksUsed < s.autoAttacksAllowed ? h.po : 0;
    for (const sp of h.spells) {
      if (!sp.damageType || (h.cooldowns[sp.id] || 0) > 0 || h.currentMana < sp.manaCost || s.spellsUsed[sp.id]) continue;
      reach = Math.max(reach, Math.min(sp.range || 0, 12));
    }
    if (reach > 0 && enemies.length) {
      take(byThreat(moves.filter(m => enemies.some(e => Math.abs(e.position.x - m.x) + Math.abs(e.position.y - m.y) <= reach))), p.movesAttack);
    }
    take(byThreat(moves.filter(m => ZONES.some(z => inZone(z, m)))), p.movesZone);
    take(byThreat(moves), p.movesSafe);
    if (allies.length) {
      const dAlly = m => Math.min(...allies.map(a => Math.abs(a.position.x - m.x) + Math.abs(a.position.y - m.y)));
      take(moves.slice().sort((a, b) => dAlly(a) - dAlly(b)), p.movesAlly);
    }
    if (enemies.length) {
      const weakest = enemies.reduce((b, e) => (e.currentHP / e.maxHP < b.currentHP / b.maxHP ? e : b));
      const dW = m => Math.abs(weakest.position.x - m.x) + Math.abs(weakest.position.y - m.y);
      take(moves.slice().sort((a, b) => dW(a) - dW(b)), p.movesAdvance);
    }
    if (h.currentHP / h.maxHP < p.lowHp) take(moves.filter(m => HEAL_ZONE_CELL_SET.has(`${m.x},${m.y}`)), p.movesHeal);
    return [...keep.values()];
  }
}
