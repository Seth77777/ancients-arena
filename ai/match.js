// ============================================================
// UNE PARTIE ENTRE DEUX BOTS (utilisé par l'arène, les tests, plus tard le self-play)
// ============================================================

import { newGame, toReplay, actionToString } from '../engine/index.js';

/**
 * Joue une partie complète (draft compris).
 * @param {Bot[]} bots        bots[0] joue le camp 0 (J1), bots[1] le camp 1 (J2)
 * @param {object} opts
 * @param {number} opts.seed           graine de la partie (moteur) — les bots en dérivent la leur
 * @param {number} [opts.timeBudgetMs] budget de réflexion par décision, transmis aux bots
 * @param {number} [opts.maxActions=20000] garde-fou : au-delà, la partie est déclarée nulle
 * @param {object} [opts.meta]         métadonnées ajoutées au replay
 * @returns {{ winner: 0|1|null, turns, actions, illegal, thinkMs: [number, number], replay }}
 */
export function playMatch(bots, opts) {
  const { seed, timeBudgetMs, maxActions = 20000 } = opts;
  const g = newGame({ seed });
  bots.forEach(b => b.newGame(seed));
  const thinkMs = [0, 0], decisions = [0, 0], illegal = [0, 0];
  let n = 0, aborted = false;
  try {
    while (!g.isTerminal()) {
      if (n >= maxActions) { aborted = true; break; }
      const p = g.currentPlayer();
      const t0 = performance.now();
      const a = bots[p].chooseAction(g, { timeBudgetMs });
      thinkMs[p] += performance.now() - t0;
      decisions[p]++;
      if (!g.apply(a)) {
        // Action refusée : comptée (bug de bot) puis remplacée par une action sûre
        illegal[p]++;
        if (illegal[p] <= 3) console.warn(`[match seed=${seed}] ${bots[p].name} : action refusée ${actionToString(a)}`);
        const fallback = g.phase === 'playing' ? { type: 'END_TURN' } : g.legalActions()[0];
        g.apply(fallback);
      }
      n++;
    }
  } catch (e) {
    // Plantage (règles ou bot) : on joint le replay jusqu'à l'erreur pour pouvoir la reproduire
    e.replay = toReplay(g, { bots: bots.map(b => b.name), seed, crashed: true, error: String(e.message) });
    throw e;
  }
  const winner = aborted ? null : g.winner();
  const replay = toReplay(g, {
    bots: bots.map(b => b.name), seed, timeBudgetMs: timeBudgetMs ?? null,
    aborted, illegal, thinkMs: thinkMs.map(Math.round), decisions, ...(opts.meta || {}),
  });
  if (aborted) replay.result.winner = null;
  return { winner, turns: g.globalTurn, actions: n, illegal, thinkMs, decisions, replay };
}
