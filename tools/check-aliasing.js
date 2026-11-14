// Diagnostic : cherche, au fil de parties aléatoires, des objets NON gelés atteignables par
// plusieurs chemins dans l'état (alias). Le clonage rapide (engine/clone.js) suppose que seuls
// les héros (et les entités listées) peuvent être partagés.
// Usage : node tools/check-aliasing.js [nbParties=20]
import { newGame } from '../engine/index.js';
import { randomPlayout } from '../tests/helpers.mjs';
import { findAliases } from '../engine/clone.js';

const N = +(process.argv[2] || 20);
const found = new Map();
for (let s = 1; s <= N; s++) {
  const g = newGame({ seed: s });
  randomPlayout(g, s, {
    maxActions: 6000,
    onApplied: () => {
      for (const a of findAliases(g)) {
        if (!found.has(a)) { found.set(a, s); console.log(`partie ${s} : ${a}`); }
      }
    },
  });
}
console.log(`\n${found.size} alias inattendu(s) sur ${N} parties`);
