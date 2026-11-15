// ============================================================
// AZBot — MCTS AlphaZero guidé par le réseau (prior + valeur), sans heuristique.
// chooseAction est ASYNCHRONE (inférence ONNX) : l'arène et le Labo IA l'attendent.
// Le chargement du modèle est injecté (`loadNet(chemin) → AZNet`) : onnxruntime-node dans
// Node, onnxruntime-web dans le navigateur — ce fichier ne dépend d'aucun des deux.
// ============================================================

import { Bot, randomDraftAction } from '../bot.js';
import { AZMCTS } from '../mcts/az-mcts.js';

export class AZBot extends Bot {
  /** @param {object} opts { model, sims=48, loadNet, net } */
  constructor(opts = {}) {
    super({ name: 'az', ...opts });
    this.async = true;
    this.model = opts.model;
    this.sims = opts.sims ?? 48;
    this.loadNet = opts.loadNet;
    this.net = opts.net || null;
    this.mcts = null;
  }

  async ensureNet() {
    if (!this.net) {
      if (!this.loadNet || !this.model) throw new Error('AZBot : modèle ou chargeur manquant');
      this.net = await this.loadNet(this.model);
    }
    if (!this.mcts) this.mcts = new AZMCTS({ net: this.net, rng: this.rng, sims: this.sims });
  }

  newGame(seed) {
    super.newGame(seed);
    if (this.mcts) this.mcts.rng = this.rng;
  }

  async chooseAction(state, { timeBudgetMs } = {}) {
    if (state.phase === 'draft') return randomDraftAction(state, this.rng);
    await this.ensureNet();
    // budget de temps → nombre de simulations (≈ 3 ms par simulation sur un CPU de portable)
    const sims = timeBudgetMs ? Math.max(4, Math.round(timeBudgetMs / 3)) : this.sims;
    const d = await this.mcts.decide(state, { sims });
    this.last = d;
    return d.action;
  }
}
