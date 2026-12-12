// ============================================================
// CONSEILLER D'ACHAT — valeur d'un objet POUR CE HÉROS face à CETTE équipe adverse
//
// L'achat est appliqué sur un clone (vraies règles : recettes, composants consommés, stats,
// pénétrations portées par les objets), puis on compare deux profils du héros :
//  - offensif : dégâts par tour contre les ennemis vivants (moyenne), avec les vraies formules
//    (_calcSpellDmg / _reduceDmg), chaque sort compté 1/recharge, limité par le mana régénéré,
//    attaques de base avec critique en espérance ;
//  - défensif : PV effectifs face au mélange physique/magique de l'équipe adverse.
// Score = gain offensif relatif × wOff + gain défensif relatif × wDef (+ or/tour).
// Les passifs spéciaux des objets (codés au cas par cas dans les règles) ne sont pas modélisés.
// ============================================================

import { EQUIPMENT, AA_AD_RATIO } from '../../engine/index.js';

const ROLE_DEF = { solo: 1.0, support: 0.9, roam: 0.6, mage: 0.6, dpt: 0.5 };

/** Dégâts moyens par tour de `h` contre les ennemis vivants (état `s`). */
export function offenseRate(s, h) {
  const enemies = s.players[1 - h.playerIdx].heroes.filter(e => e.isAlive);
  if (!enemies.length) return 1;
  // mana : coût par tour des sorts offensifs vs régénération
  let manaNeed = 0;
  const spells = h.spells.filter(sp => sp.damageType && sp.manaCost >= 0);
  for (const sp of spells) manaNeed += sp.manaCost / Math.max(1, (sp.cooldown || 1) - (h.cdReduction || 0));
  const regen = (h.manaRegen || 0) * (1 + (h.manaRegenPct || 0) / 100) + (h.maxMana || 0) / 20;
  const manaFactor = h.passive === 'sinys_passive' || manaNeed <= 0 ? 1 : Math.min(1, regen / manaNeed);
  const crit = Math.min(100, h.critChance || 0) / 100;
  const critMult = h.items.includes('lame_d_infini') ? 3.9 : 3;   // = _aaCritMult (1.7.0), sans Faëna
  let total = 0;
  for (const e of enemies) {
    let d = 0;
    for (const sp of spells) {
      const cd = Math.max(sp.cdMin ?? 1, (sp.cooldown || 1) - (h.cdReduction || 0));
      d += s._calcSpellDmg(h, sp, e) / Math.max(1, cd) * manaFactor;
    }
    const aa = s._reduceDmg(Math.floor(h.ad * AA_AD_RATIO * (1 + crit * (critMult - 1))), 'physical', e);
    d += aa * (1 + (h.extraAutoAttacks || 0));
    total += d * (1 + (h.lifeSteal || 0) / 200);
  }
  return Math.max(1, total / enemies.length);
}

/** PV effectifs de `h` face au mélange de dégâts de l'équipe adverse. */
export function defenseRate(s, h) {
  const enemies = s.players[1 - h.playerIdx].heroes.filter(e => e.isAlive);
  let ad = 0, ap = 0;
  for (const e of enemies) { ad += e.ad || 0; ap += e.ap || 0; }
  const phys = ad + ap > 0 ? ad / (ad + ap) : 0.5;
  const red = r => Math.min(80, Math.max(0, r)) / 100;
  const taken = phys * (1 - red(h.armor)) + (1 - phys) * (1 - red(h.mr));
  const regen = (h.hpRegen || 0) * (1 + (h.hpRegenPct || 0) / 100);
  return (h.maxHP + 4 * regen + (h.shield || 0)) / Math.max(0.2, taken);
}

export class ItemAdvisor {
  constructor({ wOff = 1.0, wDef = null, goldPerTurnValue = 0.002 } = {}) {
    this.wOff = wOff; this.wDef = wDef; this.gpt = goldPerTurnValue;
  }

  /** Score d'une action BUY dans l'état s (plus grand = meilleur ; null si refusée). */
  score(s, buy) {
    const h0 = s.currentHero;
    const c = s.clone();
    if (!c.apply(buy, { trusted: true })) return null;
    const h1 = c.currentHero;
    const o0 = offenseRate(s, h0), o1 = offenseRate(c, h1);
    const d0 = defenseRate(s, h0), d1 = defenseRate(c, h1);
    const wDef = this.wDef ?? (ROLE_DEF[h0.roleId] ?? 0.7);
    const it = EQUIPMENT[buy.item];
    const remainingTurns = Math.max(0, 100 - s.globalTurn);
    const gptGain = ((h1.goldPerTurn || 0) - (h0.goldPerTurn || 0)) * remainingTurns;
    return this.wOff * (o1 / o0 - 1) + wDef * (d1 / d0 - 1) + this.gpt * gptGain / 100 + 1e-6 * (it.totalCost || 0);
  }

  /** Les n meilleurs achats parmi `buys` (actions BUY), du meilleur au moins bon. */
  best(s, buys, n = 2) {
    const scored = [];
    for (const b of buys) {
      if (EQUIPMENT[b.item]?.consumable) continue;
      const v = this.score(s, b);
      if (v !== null && v > 0) scored.push([v, b]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    return scored.slice(0, n).map(x => x[1]);
  }
}
