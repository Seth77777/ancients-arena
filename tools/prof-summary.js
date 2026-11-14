// Résume un profil CPU V8 (.cpuprofile) : temps propre par fonction.
// Usage : node --cpu-prof --cpu-prof-dir=DIR <script> ; node tools/prof-summary.js DIR [nb=30]
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const top = +(process.argv[3] || 30);
const file = fs.statSync(dir).isDirectory()
  ? path.join(dir, fs.readdirSync(dir).filter(f => f.endsWith('.cpuprofile')).sort().pop())
  : dir;
const p = JSON.parse(fs.readFileSync(file, 'utf8'));
const byId = new Map(p.nodes.map(n => [n.id, n]));
const t = new Map();
let total = 0;
for (let i = 0; i < p.samples.length; i++) {
  const d = p.timeDeltas[i] || 0;
  total += d;
  const cf = byId.get(p.samples[i]).callFrame;
  const k = `${cf.functionName || '(anonyme)'}  ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`;
  t.set(k, (t.get(k) || 0) + d);
}
for (const [k, d] of [...t].sort((a, b) => b[1] - a[1]).slice(0, top)) {
  console.log(`${(100 * d / total).toFixed(1).padStart(5)} %  ${k}`);
}
