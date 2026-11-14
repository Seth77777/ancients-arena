// Calibration de la carte de menace : menace prédite en fin de tour d'un héros vs PV réellement
// perdus avant son tour suivant. Usage : node tools/check-threat.js [botJ1] [botJ2] [--games 4]
import { newGame } from '../engine/index.js';
import { createBot } from '../ai/registry.js';
import { ThreatModel } from '../ai/eval/threat.js';
import { parseArgs } from './arena.js';

const { pos, o } = parseArgs(process.argv.slice(2));
const specs = [pos[0] || 'planner', pos[1] || 'greedy'];
const T = new ThreatModel();
const rows = [];
for (let gi = 0; gi < +(o.games ?? 4); gi++) {
  const bots = specs.map(s => createBot(s));
  const g = newGame({ seed: 400 + gi });
  bots.forEach(b => b.newGame(400 + gi));
  const pending = new Map(); // instanceId → { predicted, hpEff, maxHP }
  while (!g.isTerminal()) {
    const p = g.currentPlayer();
    const a = bots[p].chooseAction(g, {});
    const h = g.currentHero;
    if (h && a.type === 'END_TURN' && h.position) {
      pending.set(h.instanceId, { predicted: T.threatAt(g, h, h.position.x, h.position.y), hp: h.currentHP + (h.shield || 0), maxHP: h.maxHP, hero: h.instanceId });
    }
    if (!g.apply(a)) g.apply({ type: 'END_TURN' });
    // début du tour suivant d'un héros suivi → dégâts réellement subis
    const c = g.currentHero;
    if (c && pending.has(c.instanceId) && g.phase === 'playing') {
      const e = pending.get(c.instanceId); pending.delete(c.instanceId);
      rows.push({ ...e, lost: Math.max(0, e.hp - (c.currentHP + (c.shield || 0))), died: false });
    }
    // héros morts entre-temps
    for (const [id, e] of pending) {
      const hh = g.players.flatMap(x => x.heroes).find(x => x.instanceId === id);
      if (!hh.isAlive) { rows.push({ ...e, lost: e.hp, died: true }); pending.delete(id); }
    }
  }
}
// Regroupement par tranche de menace prédite (en % des PV effectifs)
const bins = [0, 0.01, 0.25, 0.5, 1, 2, 99];
console.log('menace prédite / PVeff   n     PV perdus moyens (% PVeff)   morts');
for (let i = 0; i < bins.length - 1; i++) {
  const r = rows.filter(x => x.predicted / x.hp >= bins[i] && x.predicted / x.hp < bins[i + 1]);
  if (!r.length) continue;
  const lost = r.reduce((s, x) => s + x.lost / x.hp, 0) / r.length;
  const pred = r.reduce((s, x) => s + x.predicted / x.hp, 0) / r.length;
  console.log(`[${bins[i]}, ${bins[i + 1]})`.padEnd(14) + `prédit ${(100 * pred).toFixed(0).padStart(4)} %  ${String(r.length).padStart(5)}   ${(100 * lost).toFixed(1).padStart(6)} %   ${r.filter(x => x.died).length}`);
}
const deaths = rows.filter(x => x.died);
console.log(`\nmorts : ${deaths.length} ; menace prédite moyenne avant la mort : ${(100 * deaths.reduce((s, x) => s + x.predicted / x.hp, 0) / Math.max(1, deaths.length)).toFixed(0)} % des PVeff`);
