// Compare plusieurs variantes d'un bot contre un adversaire fixe, en arène miroir.
// Usage : node tools/compare.js <adversaire> <variante1> <variante2> ... [--games 40] [--seed 900] [--time 60]
// Écrit un récapitulatif (une ligne par variante) ; arènes dans un dossier temporaire.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { runArena, parseArgs } from './arena.js';

const { pos, o } = parseArgs(process.argv.slice(2));
const [opp, ...variants] = pos;
const out = o.out ? path.resolve(o.out) : fs.mkdtempSync(path.join(os.tmpdir(), 'compare-'));
const rows = [];
for (const v of variants) {
  const s = await runArena({ botA: v, botB: opp, games: +(o.games ?? 40), seed: +(o.seed ?? 900), timeBudgetMs: o.time ? +o.time : undefined, out, quiet: true, mirror: true });
  const line = `${(100 * s.winRateA).toFixed(1).padStart(5)} %  [${(100 * s.ci95[0]).toFixed(0)}–${(100 * s.ci95[1]).toFixed(0)}]  ${s.wins}V ${s.draws}N ${s.losses}D  crash ${s.crashes}  ${s.elapsedS}s  ${v}`;
  console.log(line);
  rows.push(line);
}
fs.appendFileSync(path.join(out, 'compare.txt'), rows.join('\n') + '\n');
