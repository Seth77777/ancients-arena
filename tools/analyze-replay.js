// Analyse d'une partie : rejoue un replay (ou joue une partie entre deux bots) et affiche
// l'évolution par camp (héros vivants, or total, PV totaux) et le bilan des héros.
// Usage : node tools/analyze-replay.js <replay.json>
//         node tools/analyze-replay.js --play planner greedy [--seed 1]
import fs from 'node:fs';
import { fromReplay, newGame, toReplay } from '../engine/index.js';
import { createBot } from '../ai/registry.js';
import { playMatch } from '../ai/match.js';
import { parseArgs } from './arena.js';

const { pos, o } = parseArgs(process.argv.slice(2));
let replay;
if (o.play) {
  const specs = [o.play, pos[0]];
  replay = playMatch(specs.map(s => createBot(s)), { seed: +(o.seed ?? 1) }).replay;
} else {
  replay = JSON.parse(fs.readFileSync(pos[0], 'utf8'));
}
void toReplay;
console.log(`Bots : J1=${replay.meta?.bots?.[0]}  J2=${replay.meta?.bots?.[1]}  vainqueur=${replay.result.winner}  tours=${replay.result.turns}`);

const g = newGame({ seed: replay.seed, setup: replay.setup });
let lastTurn = 0;
const row = () => {
  const cells = g.players.map(p => {
    const alive = p.heroes.filter(h => h.isAlive);
    const gold = p.heroes.reduce((s, h) => s + (h.totalGoldEarned || 0), 0);
    const hp = alive.reduce((s, h) => s + h.currentHP, 0);
    return `${alive.length} vivants ${String(Math.round(gold / 100) / 10).padStart(5)}k or ${String(hp).padStart(6)} PV`;
  });
  console.log(`tour ${String(g.globalTurn).padStart(3)} | J1 ${cells[0]} | J2 ${cells[1]}`);
};
for (const a of replay.actions) {
  g.apply(a);
  if (g.phase === 'playing' && g.globalTurn !== lastTurn && (g.globalTurn % 10 === 1 || g.isTerminal())) { lastTurn = g.globalTurn; row(); }
}
row();
for (const [pi, p] of g.players.entries()) {
  console.log(`\nJ${pi + 1} :`);
  for (const h of p.heroes) console.log(`  ${h.name.padEnd(14)} ${h.isAlive ? 'vivant' : 'mort  '} K/D/A ${h.kills || 0}/${h.deaths || 0}/${h.assists || 0}  or gagné ${h.totalGoldEarned || 0}  objets ${h.items.length}`);
}
void fromReplay;
