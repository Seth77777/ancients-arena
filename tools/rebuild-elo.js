// Reconstruit arena/results.json et arena/ratings.json à partir des index de TOUTES les arènes
// (arena/replays/*/index.json), avec les identifiants Elo actuels (budget de temps inclus).
// Usage : node tools/rebuild-elo.js [dossierArena=arena]
import fs from 'node:fs';
import path from 'node:path';
import { addResult, computeRatings } from '../ai/elo.js';
import { eloId } from './arena.js';

const out = path.resolve(process.argv[2] || 'arena');
const table = {};
let runs = 0, games = 0;
for (const run of fs.readdirSync(path.join(out, 'replays')).sort()) {
  const f = path.join(out, 'replays', run, 'index.json');
  if (!fs.existsSync(f)) continue;
  const idx = JSON.parse(fs.readFileSync(f, 'utf8'));
  runs++;
  for (const gm of idx.games) {
    if (gm.p1 === gm.p2) continue;
    const id = s => eloId(s, idx.timeBudgetMs);
    addResult(table, id(gm.p1), id(gm.p2), gm.winner === null ? null : id(gm.winner));
    games++;
  }
}
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(table, null, 2));
const ratings = computeRatings(table);
fs.writeFileSync(path.join(out, 'ratings.json'), JSON.stringify({ updated: new Date().toISOString(), ratings }, null, 2));
console.log(`${runs} arènes, ${games} parties`);
for (const x of ratings) console.log(`  ${String(x.elo).padStart(5)}  ${x.bot.padEnd(30)} ${String(x.games).padStart(5)} parties, score ${(100 * x.score).toFixed(1)} %`);
