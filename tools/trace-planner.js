// Trace les plans du PlannerBot pendant une partie contre un autre bot.
// Usage : node tools/trace-planner.js [adversaire=greedy] [--seed 102] [--turns 12] [--planner spec]
import { newGame, actionToString } from '../engine/index.js';
import { createBot } from '../ai/registry.js';
import { parseArgs } from './arena.js';

const { pos, o } = parseArgs(process.argv.slice(2));
const seed = +(o.seed ?? 102), maxTurn = +(o.turns ?? 12), fromTurn = +(o.from ?? 1);
const planner = createBot(o.planner || 'planner'), other = createBot(pos[0] || 'greedy');
const bots = [planner, other];
const g = newGame({ seed });
bots.forEach(b => b.newGame(seed));
const origPlan = planner.planner.plan.bind(planner.planner);
planner.planner.plan = (s, opts) => {
  const r = origPlan(s, opts);
  const h = s.currentHero;
  if (s.globalTurn < fromTurn) return r;
  const near = s._getEnemies(h.playerIdx).filter(e => e.position && Math.abs(e.position.x - h.position.x) + Math.abs(e.position.y - h.position.y) <= 8)
    .map(e => `${e.name}@${Math.abs(e.position.x - h.position.x) + Math.abs(e.position.y - h.position.y)}(${Math.round(100 * e.currentHP / e.maxHP)}%)`).join(' ');
  const zone = near ? `  ennemis proches: ${near}` : '';
  console.log(`T${s.globalTurn} ${h.name.padEnd(10)} (${h.position.x},${h.position.y}) PV ${h.currentHP}/${h.maxHP} or ${h.gold} | v=${r.value.toFixed(3)} n=${r.nodes} prof=${r.depth} ${r.ms.toFixed(0)}ms${zone}`);
  console.log('     ' + r.actions.map(actionToString).join(' ; '));
  return r;
};
while (!g.isTerminal() && g.globalTurn <= maxTurn) {
  const p = g.currentPlayer();
  const a = bots[p].chooseAction(g, {});
  if (!g.apply(a)) g.apply({ type: 'END_TURN' });
}
