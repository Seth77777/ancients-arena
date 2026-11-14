// Profilage : parties aléatoires jouées en appliquant chaque coup en mode `trusted` sur un
// clone jetable (schéma utilisé par la recherche). Usage : node --cpu-prof tools/profile-trusted.js [n]
import { newGame, Rng } from '../engine/index.js';

const n = +(process.argv[2] || 4);
const t0 = performance.now();
let actions = 0;
for (let s = 1; s <= n; s++) {
  let g = newGame({ seed: s, record: false });
  const rng = new Rng(s);
  while (!g.isTerminal()) {
    const acts = g.legalActions({ excludeGeneric: true });
    let a = (g.phase === 'playing' && rng.next() < 0.2) ? acts[0] : acts[rng.int(acts.length)];
    const c = g.clone();
    if (c.apply(a, { trusted: true })) { g = c; actions++; }
    else if (g.phase === 'playing') { g.apply({ type: 'END_TURN' }); actions++; }
  }
}
const dt = (performance.now() - t0) / 1000;
console.log(`${n} parties, ${actions} actions, ${(n / dt).toFixed(2)} parties/s, ${(actions / dt).toFixed(0)} actions/s (clone + apply)`);
