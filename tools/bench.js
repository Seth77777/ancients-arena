// ============================================================
// BENCHMARK DU MOTEUR
//   node tools/bench.js [secondesParMesure=3]
// Mesure : parties aléatoires complètes/s, clone()/s, apply()/s, legalActions()/s, hash()/s.
// ============================================================
import { newGame, Rng } from '../engine/index.js';
import { randomPlayout } from '../tests/helpers.mjs';

const SECONDS = +(process.argv[2] || 3);

function timeIt(label, fn, unit = 'op') {
  // échauffement
  const warmEnd = performance.now() + 300;
  while (performance.now() < warmEnd) fn();
  let n = 0;
  const t0 = performance.now();
  const end = t0 + SECONDS * 1000;
  while (performance.now() < end) n += fn();
  const dt = (performance.now() - t0) / 1000;
  const rate = n / dt;
  console.log(`${label.padEnd(42)} ${rate.toFixed(rate < 100 ? 2 : 0).padStart(10)} ${unit}/s   (${(1e6 / rate).toFixed(1)} µs/${unit})`);
  return rate;
}

// Collection d'états variés (milieu de partie) pour les micro-benchmarks
const states = [];
for (let s = 1; states.length < 60; s++) {
  const g = newGame({ seed: s });
  let k = 0;
  randomPlayout(g, s, { maxActions: 3000, onApplied: () => { if (++k % 50 === 0 && !g.isTerminal() && g.phase === 'playing') states.push(g.clone()); } });
}
console.log(`Moteur Ancients Arena — ${states.length} états de test, ${SECONDS}s par mesure\n`);

let i = 0;
const next = () => states[(i++) % states.length];

timeIt('clone()', () => { next().clone(); return 1; });
timeIt('hash()', () => { next().hash(); return 1; });
timeIt('legalActions() (pseudo-légal)', () => { next().legalActions(); return 1; });
timeIt('clone() + apply(action aléatoire)', () => {
  const c = next().clone();
  const acts = c.legalActions();
  c.apply(acts[(i * 7919) % acts.length]);
  return 1;
});
// apply seul : on prépare des clones à l'avance (hors chrono) puis on applique
{
  const prepared = [];
  timeIt('apply(action) seul (hors clone)', () => {
    if (!prepared.length) {
      for (let k = 0; k < 200; k++) { const c = next().clone(); const acts = c.legalActions(); prepared.push([c, acts[(k * 31) % acts.length]]); }
    }
    const [c, a] = prepared.pop();
    c.apply(a);
    return 1;
  });
}
{
  const prepared = [];
  timeIt('apply(action, { trusted }) seul', () => {
    if (!prepared.length) {
      for (let k = 0; k < 200; k++) { const c = next().clone(); const acts = c.legalActions(); prepared.push([c, acts[(k * 31) % acts.length]]); }
    }
    const [c, a] = prepared.pop();
    c.apply(a, { trusted: true });
    return 1;
  });
}
const rng = new Rng(123);
timeIt('partie aléatoire complète (draft → fin)', () => {
  const g = newGame({ seed: rng.int(1e9) });
  randomPlayout(g, rng.int(1e9), { maxActions: 100000 });
  return 1;
}, 'partie');
