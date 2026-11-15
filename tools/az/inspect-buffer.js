// Inspecte le replay buffer : nombre d'échantillons, répartition des résultats z, taille.
// Usage : node tools/az/inspect-buffer.js [dossier=D:/AncientsArena-AI/buffer] [préfixe]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dir = process.argv[2] || 'D:/AncientsArena-AI/buffer';
const prefix = process.argv[3] || '';
let files = 0, samples = 0;
const z = { '1': 0, '-1': 0, '0': 0 };
const perFile = [];
for (const f of fs.readdirSync(dir).filter(x => x.startsWith(prefix) && x.endsWith('.jsonl.gz')).sort()) {
  const lines = zlib.gunzipSync(fs.readFileSync(path.join(dir, f))).toString('utf8').split('\n').filter(Boolean);
  files++; samples += lines.length;
  let zs = new Set();
  for (const l of lines) { const s = JSON.parse(l); z[String(s.z)]++; zs.add(s.z); }
  perFile.push(`${f}: ${lines.length} échantillons, z ∈ {${[...zs].join(', ')}}`);
}
console.log(perFile.join('\n'));
console.log(`\n${files} fichiers, ${samples} échantillons — z=+1 : ${z['1']}, z=−1 : ${z['-1']}, z=0 (nul) : ${z['0']}`);
