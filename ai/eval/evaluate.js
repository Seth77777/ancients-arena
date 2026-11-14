// ============================================================
// FONCTION D'ÉVALUATION PONDÉRÉE (fin de tour du héros courant)
//
// V(état, camp) = Σ alliés − Σ ennemis de :
//   alive                       par héros vivant (un kill vaut alive + hp)
//   hp × ((PV + bouclier×shieldFactor) / PVmax) ^ hpExponent     (concave : concentration du feu)
//   goldPer1000 × (or + valeur des objets × itemFactor) / 1000
//   zonePer1000 × or attendu des zones de gold (part de chaque héros présent) / 1000
// − threatScale × Σ alliés perteAttendue(menace)   + offenseDiscount × Σ ennemis perteAttendue(notre menace)
//   (courbe de perte calée sur des parties réelles, voir expectedLoss et ai/eval/threat.js)
// + potentiels (corrigent l'horizon d'un seul tour) : approche des zones, chasse (fin de partie)
// Partie terminée : ±win.
// Poids : ai/config/eval-weights.json (ou passés en option).
// ============================================================

import { EQUIPMENT, ZONES, inZone, HEAL_ZONE_CELL_SET } from '../../engine/index.js';
import DEFAULT_WEIGHTS from '../config/eval-weights.json' with { type: 'json' };
import { ThreatModel } from './threat.js';

export { DEFAULT_WEIGHTS };

const ZONE_GOLD = { N: 500, C: 500, S: 700 };

export function itemValue(hero) {
  let v = 0;
  for (const id of hero.items) v += EQUIPMENT[id]?.totalCost || 0;
  return v;
}

export class Evaluator {
  constructor(weights = {}) {
    this.w = { ...DEFAULT_WEIGHTS, ...weights };
    this.threat = new ThreatModel();
  }

  /** Valeur de l'état pour le camp `me` (plus c'est grand, mieux c'est). */
  evaluate(state, me) {
    const w = this.w;
    if (state.isTerminal()) {
      const win = state.winner();
      return win === null ? 0 : (win === me ? w.win : -w.win);
    }
    // Progression de la partie : l'or perd sa valeur, l'agressivité monte (voir la config)
    const late = Math.min(1, Math.max(0, (state.globalTurn - w.lateStartTurn) / Math.max(1, w.lateFullTurn - w.lateStartTurn)));
    const goldW = 1 - w.lateGoldDecay * late;
    const offW = w.offenseDiscount * (1 + w.lateAggression * late);
    const thrW = w.threatScale * (1 - w.lateThreatRelief * late);
    const enemies = state.players[1 - me].heroes.filter(e => e.isAlive && e.position);
    // Chasse renforcée quand on mène au nombre de héros (achever les derniers survivants)
    const aliveDiff = state.players[me].heroes.filter(h => h.isAlive).length - enemies.length;
    const huntW = late * w.huntWeight * (1 + w.huntAheadBonus * Math.max(0, aliveDiff));
    let v = 0;
    for (let pi = 0; pi < state.players.length; pi++) {
      const s = pi === me ? 1 : -1;
      for (const h of state.players[pi].heroes) {
        if (!h.isAlive) continue;
        // PV : valeur CONCAVE (exposant < 1) → les dégâts sur une cible déjà basse valent plus
        // (concentration du feu), et protéger un allié bas devient prioritaire.
        const ehp = h.currentHP + (h.shield || 0) * w.shieldFactor;
        v += s * (w.alive + w.hp * Math.pow(Math.min(1.5, ehp / h.maxHP), w.hpExponent));
        v += s * goldW * w.goldPer1000 * (h.gold + itemValue(h) * w.itemFactor) / 1000;
        if (s < 0 && h.position && offW) {
          // Potentiel offensif : ce que notre camp peut infliger à cet ennemi au prochain tour
          const t = this.threat.threatAt(state, h, h.position.x, h.position.y);
          if (t > 0) v += offW * this.expectedLoss(t, h);
        }
        if (s > 0 && h.position) {
          // Zone de soin : le soin (35 % des PV manquants) n'est appliqué qu'à END_TURN, après
          // l'évaluation — on l'anticipe pour le héros dont c'est le tour.
          if (h === state.currentHero && !(h.healZoneCooldown > 0) && h.currentHP < h.maxHP &&
              HEAL_ZONE_CELL_SET.has(`${h.position.x},${h.position.y}`)) {
            const heal = Math.floor((h.maxHP - h.currentHP) * 0.35 * (h.hemorrhageTurns > 0 ? 0.5 : 1));
            const f0 = Math.min(1.5, ehp / h.maxHP), f1 = Math.min(1.5, (ehp + heal) / h.maxHP);
            v += w.hp * (Math.pow(f1, w.hpExponent) - Math.pow(f0, w.hpExponent));
          }
          if (w.zoneApproachPer1000) v += goldW * w.zoneApproachPer1000 * this.zoneApproach(state, h) / 1000;
          if (huntW > 0) v += huntW * this.huntPotential(h, enemies);
          if (w.cohesion) {
            // Isolement : distance à l'allié vivant le plus proche
            let dA = Infinity;
            for (const a of state.players[me].heroes) {
              if (a === h || !a.isAlive || !a.position) continue;
              const d = Math.abs(a.position.x - h.position.x) + Math.abs(a.position.y - h.position.y);
              if (d < dA) dA = d;
            }
            if (dA < Infinity) v -= w.cohesion * Math.max(0, dA - w.cohesionRadius) / 10;
          }
          // Perte attendue au prochain tour (courbe calée sur des parties réelles)
          const t = this.threat.threatAt(state, h, h.position.x, h.position.y);
          if (t > 0) v -= thrW * this.expectedLoss(t, h);
        }
      }
    }
    v += goldW * w.zonePer1000 * this.zoneGold(state, me) / 1000;
    return v;
  }

  /**
   * Valeur perdue attendue par le héros h exposé à une menace t (dégâts potentiels au prochain
   * tour). Courbe calée par tools/check-threat.js : avec r = t / PV effectifs,
   *   PV perdus ≈ min(1, threatLossSlope·r) × PV effectifs, P(mort) ≈ min(deathMax, deathSlope·(r−1)).
   * Valeur = perte de la composante PV + P(mort) × (alive + PV restants).
   */
  expectedLoss(t, h) {
    const w = this.w;
    const hpEff = Math.max(1, h.currentHP + (h.shield || 0) * w.shieldFactor);
    const r = t / hpEff;
    const frac = Math.min(1.5, hpEff / h.maxHP);
    const pDeath = Math.min(w.deathMax, Math.max(0, w.deathSlope * (r - 1)));
    const lossFrac = Math.min(1, w.threatLossSlope * r);
    const hpVal = f => w.hp * Math.pow(Math.max(0, f), w.hpExponent);
    const survLoss = hpVal(frac) - hpVal(frac * (1 - lossFrac));
    return (1 - pDeath) * survLoss + pDeath * (w.alive + hpVal(frac));
  }

  /**
   * Potentiel de chasse d'un allié : attrait de l'ennemi le plus « rentable » (le plus faible),
   * décoté par γ^(tours de marche pour l'avoir à portée). Donne un gradient vers le combat quand
   * les ennemis sont trop loin pour la carte de menace (même principe que zoneApproach).
   */
  huntPotential(h, enemies) {
    const pm = Math.max(1, h.pm);
    let reach = h.po || 1;
    for (const sp of h.spells) if (sp.damageType && sp.range < 50) reach = Math.max(reach, sp.range);
    let best = 0;
    for (const e of enemies) {
      const d = Math.abs(e.position.x - h.position.x) + Math.abs(e.position.y - h.position.y);
      const turns = Math.ceil(Math.max(0, d - reach) / pm);
      const val = (1 - 0.5 * e.currentHP / e.maxHP) * Math.pow(this.w.huntGamma, turns);
      if (val > best) best = val;
    }
    return best;
  }

  /**
   * Potentiel d'approche des zones pour un héros : meilleur or espéré d'une zone (part s'il
   * la rejoint), décoté par γ^(tours nécessaires pour l'atteindre). Corrige l'effet d'horizon
   * d'une évaluation limitée à la fin du tour courant (un pas vers la zone vaut quelque chose).
   */
  zoneApproach(state, h) {
    const w = this.w, pm = Math.max(1, h.pm);
    let best = 0;
    for (const z of ZONES) {
      let present = 0, dist = Infinity;
      for (const p of state.players) for (const x of p.heroes) if (x !== h && x.isAlive && x.position && inZone(z, x.position)) present++;
      for (const c of z.cells) { const d = Math.abs(c.x - h.position.x) + Math.abs(c.y - h.position.y); if (d < dist) dist = d; }
      const share = ZONE_GOLD[z.id] / (present + 1) * (h.roleId === 'roam' ? 1 / 3 : 1);
      const val = share * Math.pow(w.zoneApproachGamma, Math.ceil(dist / pm));
      if (val > best) best = val;
    }
    return best;
  }

  /** Or attendu des zones (allié − ennemi), d'après les positions actuelles. */
  zoneGold(state, me) {
    let v = 0;
    for (const z of ZONES) {
      const present = [];
      for (const p of state.players) for (const h of p.heroes) if (h.isAlive && h.position && inZone(z, h.position)) present.push(h);
      if (!present.length) continue;
      const share = ZONE_GOLD[z.id] / present.length;
      for (const h of present) v += (h.playerIdx === me ? 1 : -1) * (h.roleId === 'roam' ? share / 3 : share);
    }
    return v;
  }
}
