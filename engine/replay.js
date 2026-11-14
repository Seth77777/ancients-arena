// ============================================================
// PARTIES : création, enregistrement et rejeu (format JSON)
//
// Un replay = graine + configuration de départ + liste d'actions. Rejouer les actions
// depuis la même graine redonne exactement la même partie (vérifié par les tests).
//
// {
//   "format": "ancients-arena-replay", "version": 1,
//   "seed": 12345,
//   "setup": null | { "teams": [[typeId...], [typeId...]], "runes": { typeId: runeId } },
//   "actions": [ { "type": "MOVE_TO", "x": 3, "y": 4 }, ... ],
//   "result": { "winner": 0|1|null, "turns": 42 },   // informatif
//   "meta": { ... }                                     // libre (bots, date...)
// }
// ============================================================

import { GameState } from './api.js';

export const REPLAY_FORMAT = 'ancients-arena-replay';
export const REPLAY_VERSION = 1;

/**
 * Nouvelle partie.
 * @param {object} [opts]
 * @param {number} [opts.seed]
 * @param {boolean} [opts.log=false]   journal texte (inutile et coûteux en simulation)
 * @param {object} [opts.setup]        { teams: [[...],[...]], runes } : saute le draft
 * @param {boolean} [opts.record=true] enregistrer les actions appliquées (state.actionLog)
 */
export function newGame(opts = {}) {
  const seed = (opts.seed ?? ((Math.random() * 0x100000000) >>> 0)) >>> 0;
  const g = new GameState({ seed, log: !!opts.log });
  g.seed = seed;
  g.setup = opts.setup || null;
  if (opts.setup) {
    g.draft.runeSelections = { ...(opts.setup.runes || {}) };
    g.draft.picks = [[...opts.setup.teams[0]], [...opts.setup.teams[1]]];
    g.draft.phase = 'done';
    g.startGame(opts.setup.teams[0], opts.setup.teams[1]);
  }
  if (opts.record !== false) g.actionLog = [];
  return g;
}

/** Replay JSON (objet) d'une partie créée par newGame(). */
export function toReplay(g, meta = {}) {
  return {
    format: REPLAY_FORMAT,
    version: REPLAY_VERSION,
    seed: g.seed,
    setup: g.setup || null,
    actions: (g.actionLog || []).slice(),
    result: { winner: g.winner(), turns: g.globalTurn },
    meta,
  };
}

/**
 * Rejoue un replay. Lève une erreur si une action est refusée (replay incohérent).
 * @param {object|string} replay
 * @param {object} [opts] { upTo: nombre d'actions à rejouer, log }
 */
export function fromReplay(replay, opts = {}) {
  const r = typeof replay === 'string' ? JSON.parse(replay) : replay;
  if (r.format !== REPLAY_FORMAT) throw new Error('Format de replay inconnu');
  const g = newGame({ seed: r.seed, setup: r.setup, log: opts.log });
  const n = opts.upTo ?? r.actions.length;
  for (let i = 0; i < n; i++) {
    if (!g.apply(r.actions[i])) throw new Error(`Replay : action ${i} refusée (${JSON.stringify(r.actions[i])})`);
  }
  return g;
}
