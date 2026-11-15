// ============================================================
// REGISTRE DES BOTS — nom → fabrique. Utilisé par l'arène (et plus tard le Labo IA).
// Un nom peut porter des options : "random:endTurnProb=0.3".
// ============================================================

import { RandomBot } from './bots/random-bot.js';
import { GreedyBot } from './bots/greedy-bot.js';
import { PlannerBot } from './bots/planner-bot.js';
import { MCTSBot } from './bots/mcts-bot.js';
import { AZBot } from './bots/az-bot.js';

export const BOTS = {
  random: opts => new RandomBot(opts),
  greedy: opts => new GreedyBot(opts),
  planner: opts => new PlannerBot(opts),
  mcts: opts => new MCTSBot(opts),
  // "az:model=D:/AncientsArena-AI/models/gen-0003.onnx,sims=48" — nécessite extra.loadNet
  az: opts => new AZBot(opts),
};

/** Crée un bot à partir d'une spécification "nom" ou "nom:cle=valeur,cle2=valeur2". */
export function createBot(spec, extra = {}) {
  // (découpe sur le PREMIER « : » seulement : les chemins Windows « D:/... » en contiennent)
  const cut = spec.indexOf(':');
  const name = cut < 0 ? spec : spec.slice(0, cut);
  const args = cut < 0 ? '' : spec.slice(cut + 1);
  const factory = BOTS[name];
  if (!factory) throw new Error(`Bot inconnu : ${name} (connus : ${Object.keys(BOTS).join(', ')})`);
  const opts = { ...extra };
  if (args) for (const kv of args.split(',')) {
    const eq = kv.indexOf('=');
    const k = kv.slice(0, eq), v = kv.slice(eq + 1);
    opts[k] = v !== '' && !isNaN(+v) ? +v : v;
  }
  const bot = factory(opts);
  bot.name = spec; // l'identifiant (classement Elo) inclut les options
  return bot;
}
