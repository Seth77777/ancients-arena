// Statistiques des runes à partir des replays de l'arène (runes tirées au hasard par les bots de
// référence → comparaison équitable). Pour chaque (rôle, rune) : parties, score (nul = ½).
// Usage : node tools/rune-stats.js [dossierArena=arena] [--min 30] [--json fichier]
import fs from 'node:fs';
import path from 'node:path';
import { fromReplay, RUNES, HERO_TYPES } from '../engine/index.js';
import { parseArgs } from './arena.js';

const { pos, o } = parseArgs(process.argv.slice(2));
const root = path.resolve(pos[0] || 'arena');
const minGames = +(o.min ?? 30);
const stats = {}; // role → rune → { n, pts }
let games = 0;
for (const run of fs.readdirSync(path.join(root, 'replays'))) {
  const dir = path.join(root, 'replays', run);
  for (const f of fs.readdirSync(dir).filter(x => x.startsWith('game-'))) {
    const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    // La rune de chaque héros est dans le setup (miroir) ou dans les actions PICK (draft)
    const runeOf = {};
    if (r.setup) Object.assign(runeOf, r.setup.runes);
    for (const a of r.actions) if (a.type === 'PICK') runeOf[a.hero] = a.rune;
    const teams = r.setup ? r.setup.teams : [[], []];
    if (!r.setup) { const g = fromReplay(r, { upTo: r.actions.findIndex(a => a.type !== 'BAN' && a.type !== 'PICK') }); teams[0] = g.draft.picks[0]; teams[1] = g.draft.picks[1]; }
    const w = r.result.winner;
    games++;
    teams.forEach((t, side) => t.forEach(id => {
      const rune = runeOf[id]; if (!rune) return;
      const role = HERO_TYPES[id].roleId;
      const e = ((stats[role] ??= {})[rune] ??= { n: 0, pts: 0 });
      e.n++; e.pts += w === null ? 0.5 : (w === side ? 1 : 0);
    }));
  }
}
console.log(`${games} parties analysées\n`);
const out = {};
for (const role of Object.keys(stats)) {
  const rows = Object.entries(stats[role]).map(([rune, e]) => [rune, e.n, e.pts / e.n]).sort((a, b) => b[2] - a[2]);
  console.log(`${role} :`);
  for (const [rune, n, s] of rows) console.log(`  ${(100 * s).toFixed(0).padStart(3)} %  (${String(n).padStart(4)})  ${RUNES[rune]?.name || rune}${n < minGames ? '  (peu de données)' : ''}`);
  out[role] = Object.fromEntries(rows.map(([rune, n, s]) => [rune, { games: n, score: +s.toFixed(4) }]));
}
if (o.json) fs.writeFileSync(o.json, JSON.stringify({ games, roles: out }, null, 2));
