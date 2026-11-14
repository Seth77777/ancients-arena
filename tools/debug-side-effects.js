// Outil de diagnostic : trouve les actions refusées qui modifient quand même l'état et
// affiche les champs modifiés. Usage : node tools/debug-side-effects.js [graine]
import { newGame, Rng, actionToString } from '../engine/index.js';

function diff(a, b, path, out, depth = 0) {
  if (out.length > 20 || depth > 6) return;
  if (a === b) return;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    if (!(Number.isNaN(a) && Number.isNaN(b))) out.push(`${path}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
    return;
  }
  if (a instanceof Set) { const sa = JSON.stringify([...a]), sb = JSON.stringify([...b]); if (sa !== sb) out.push(`${path}: Set ${sa} → ${sb}`); return; }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (['log', 'logIndex', 'rng', 'ui', 'stats', 'actionLog'].includes(k)) continue;
    const va = a[k], vb = b[k];
    if (va && typeof va === 'object' && typeof va.instanceId === 'string' && path !== '' && !path.endsWith('heroes')) {
      if (va.instanceId !== vb?.instanceId) out.push(`${path}.${k}: ref ${va.instanceId} → ${vb?.instanceId}`);
      continue;
    }
    diff(va, vb, `${path}.${k}`, out, depth + 1);
  }
}

const seed = +(process.argv[2] || 21);
const g = newGame({ seed });
const rng = new Rng(seed);
const found = new Map();
for (let step = 0; step < 6000 && !g.isTerminal(); step++) {
  const acts = g.legalActions();
  const h = g.hash();
  for (const a of acts) {
    if (a.type === 'END_TURN') continue;
    const c = g.clone();
    if (c.apply(a)) continue;
    if (c.hash() === h) continue;
    const key = a.type + ':' + (a.spell || '');
    if (found.has(key)) continue;
    const out = []; diff(g.clone(), c, '', out);
    found.set(key, out);
    console.log(`\n${actionToString(a)} (héros ${g.currentHero.instanceId}, tour ${g.globalTurn})`);
    for (const l of out) console.log('   ' + l);
  }
  let ok = false;
  if (rng.next() < 0.2) ok = g.apply(acts[0]);
  for (let t = 0; !ok && t < 20; t++) ok = g.apply(acts[rng.int(acts.length)]);
  if (!ok) g.apply({ type: 'END_TURN' });
}
console.log(`\n${found.size} type(s) d'action avec effet de bord en cas de refus`);
