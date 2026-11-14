// ============================================================
// RandomBot — référence la plus faible
// Joue une action jouable tirée au hasard ; termine son tour avec une probabilité fixe
// (sans quoi chaque tour s'étirerait jusqu'à la limite de 30 actions).
// ============================================================

import { Bot, isAccepted, randomDraftAction, END_TURN } from '../bot.js';

export class RandomBot extends Bot {
  /** @param {object} [opts] { endTurnProb = 0.15 } */
  constructor(opts = {}) {
    super({ name: 'random', ...opts });
    this.endTurnProb = opts.endTurnProb ?? 0.15;
  }

  chooseAction(state) {
    if (state.phase === 'draft') return randomDraftAction(state, this.rng);
    if (this.rng.next() < this.endTurnProb) return END_TURN;
    const acts = state.legalActions({ excludeGeneric: true });
    // Coups pseudo-légaux : on en essaie quelques-uns jusqu'à en trouver un accepté
    for (let tries = 0; tries < 20; tries++) {
      const a = acts[this.rng.int(acts.length)];
      if (a.type === 'END_TURN' || isAccepted(state, a)) return a;
    }
    return END_TURN;
  }
}
