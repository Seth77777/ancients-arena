// Joue des parties aléatoires complètes avec le moteur headless (draft compris).
// Usage : node tools/random-game.js [nbParties=1] [graine=1]
import { newGame, Rng, actionToString } from '../engine/index.js';

/**
 * Politique aléatoire « raisonnable » : choisit une action pseudo-légale au hasard, en donnant
 * à END_TURN une probabilité fixe (sinon les tours s'éternisent jusqu'à 30 actions).
 * Si l'action est refusée par les règles, en essaie une autre.
 */
export function playRandom(g, rng, { endTurnProb = 0.15, maxActions = 200000 } = {}) {
  let applied = 0, rejected = 0;
  while (!g.isTerminal() && applied < maxActions) {
    const acts = g.legalActions({ excludeGeneric: true });
    let ok = false;
    if (g.phase === 'playing' && rng.next() < endTurnProb) ok = g.apply(acts[0]); // acts[0] = END_TURN
    for (let tries = 0; !ok && tries < 20; tries++) {
      ok = g.apply(acts[rng.int(acts.length)]);
      if (!ok) rejected++;
    }
    if (!ok && g.phase === 'playing') ok = g.apply({ type: 'END_TURN' });
    if (!ok) throw new Error('aucune action applicable');
    applied++;
  }
  return { applied, rejected };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const n = +(process.argv[2] || 1), seed = +(process.argv[3] || 1);
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const g = newGame({ seed: seed + i });
    const r = playRandom(g, new Rng(seed + i));
    const dt = performance.now() - t0;
    console.log(`partie ${i}: vainqueur=${g.winner()} tours=${g.globalTurn} actions=${r.applied} refusées=${r.rejected} ${dt.toFixed(0)} ms`);
  }
}
