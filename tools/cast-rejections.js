// Diagnostic : taux de refus des CAST pseudo-légaux, par sort et type de ciblage.
// Usage : node tools/cast-rejections.js [nbParties=3]
import { newGame, Rng } from '../engine/index.js';

const N = +(process.argv[2] || 3);
const stats = new Map();
for (let s = 1; s <= N; s++) {
  const g = newGame({ seed: s });
  const rng = new Rng(s);
  while (!g.isTerminal()) {
    const acts = g.legalActions({ excludeGeneric: true });
    if (g.phase === 'playing') {
      for (const a of acts) {
        if (a.type !== 'CAST') continue;
        const spell = g.currentHero.spells.find(x => x.id === a.spell);
        const k = `${a.spell} [${spell.targetType}]`;
        const e = stats.get(k) || { ok: 0, ko: 0 };
        if (g.clone().apply(a, { trusted: true })) e.ok++; else e.ko++;
        stats.set(k, e);
      }
    }
    let ok = false;
    if (g.phase === 'playing' && rng.next() < 0.2) ok = g.apply(acts[0]);
    for (let t = 0; !ok && t < 20; t++) ok = g.apply(acts[rng.int(acts.length)]);
    if (!ok) g.apply({ type: 'END_TURN' });
  }
}
const rows = [...stats].map(([k, e]) => [k, e.ok, e.ko, e.ko / (e.ok + e.ko)]).sort((a, b) => b[2] - a[2]);
let tok = 0, tko = 0;
for (const [k, ok, ko, r] of rows) { tok += ok; tko += ko; if (ko) console.log(`${(100 * r).toFixed(0).padStart(4)} % refusés  ${String(ko).padStart(6)} / ${ok + ko}  ${k}`); }
console.log(`\nTotal CAST : ${tok} acceptés, ${tko} refusés (${(100 * tko / (tok + tko)).toFixed(1)} %)`);
