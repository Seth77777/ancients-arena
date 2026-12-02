// Vérifie la couverture d'un pack de langue (par défaut : ko) sur les messages du moteur.
//   node tools/i18n-check.mjs [langue]
// 1. Extrait tous les gabarits passés à addLog() dans engine/game-state.js (analyse acorn).
// 2. Les instancie avec des valeurs d'exemple (noms coréens, nombres, fragments des ternaires).
// 3. Les fait traduire par le VRAI traducteur (js/i18n.js chargé dans un bac à sable vm, avec
//    les données du moteur) et signale les messages qui contiennent encore du français.
// Contrôle aussi que les noms/descriptions de toutes les données sont traduits.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const acorn = require('acorn');
const lang = process.argv.slice(2).find(a => !a.startsWith('--')) || 'ko';   // --show : tout afficher

// ── Bac à sable navigateur minimal ──
const H = await import(pathToFileURL(path.join(ROOT, 'engine/data/heroes.js')));
const E = await import(pathToFileURL(path.join(ROOT, 'engine/data/equipment.js')));
const R = await import(pathToFileURL(path.join(ROOT, 'engine/data/runes.js')));
const clone = o => structuredClone(o);
const ctx = {
  HERO_TYPES: clone(H.HERO_TYPES), ROLE_BASES: clone(H.ROLE_BASES),
  EQUIPMENT: clone(E.EQUIPMENT), RUNES: clone(R.RUNES),
  localStorage: { getItem: () => lang, setItem() {} },
  location: { reload() {} },
  document: {
    documentElement: {}, body: { nodeType: 0 },
    getElementById: () => null, createElement: () => ({ setAttribute() {}, appendChild() {} }),
  },
  Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
  MutationObserver: class { observe() {} },
  alert() {}, confirm() {},
  console,
};
ctx.window = ctx;
vm.createContext(ctx);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/src="(js\/i18n[^"]*\.js)"/g)].map(m => m[1]);
for (const s of scripts) vm.runInContext(fs.readFileSync(path.join(ROOT, s), 'utf8'), ctx, { filename: s });
const t = ctx.I18N.t;

const FRENCH = /\b(?!(?:AD|AP|HP|CD|DOT|KDA|AA|ROAM|DPT|WR)\b)[A-Za-zÀ-ÖØ-öø-ÿ]{3,}/;
let problems = 0;

// ── Données ──
const checkText = (what, s) => {
  if (typeof s === 'string' && FRENCH.test(s.replace(/×AD|×AP|max\(|Manhattan/g, ''))) {
    console.log(`  [données] ${what} : ${s}`); problems++;
  }
};
for (const [id, h] of Object.entries(ctx.HERO_TYPES)) {
  checkText(`héros ${id}`, h.name);
  if (h.passiveDescription) checkText(`passif ${id}`, h.passiveDescription);
  for (const s of h.spells || []) { checkText(`sort ${s.id}`, s.name); checkText(`sort ${s.id} desc`, s.description); }
}
for (const [id, it] of Object.entries(ctx.EQUIPMENT)) {
  checkText(`objet ${id}`, it.name); checkText(`objet ${id} passif`, it.passive);
  checkText(`objet ${id} note`, it.roleRestrictionNote);
}
for (const [id, r] of Object.entries(ctx.RUNES)) { checkText(`rune ${id}`, r.name); checkText(`rune ${id} desc`, r.desc); }

// ── Messages du moteur ──
const src = fs.readFileSync(path.join(ROOT, 'engine/game-state.js'), 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
const samples = [];
const sampleFor = e => {
  const code = src.slice(e.start, e.end);
  if (e.type === 'ConditionalExpression') {
    // fragment d'un ternaire : on teste la branche non vide
    for (const b of [e.consequent, e.alternate]) {
      if (b.type === 'Literal' && b.value) return b.value;
      if (b.type === 'TemplateLiteral') return instantiate(b);
    }
    return '';
  }
  if (/name/i.test(code)) return '섐록';
  if (/label/i.test(code)) return '검은 해악';
  if (/verb/.test(code)) return 'achète';
  if (/runeName/.test(code)) return ' [정복자]';
  if (/\btag2?\b/.test(code)) return ' (CRITIQUE, Lame Bleue)';
  if (/typeLabel/.test(code)) return 'magiques';
  if (/dmgLabel/.test(code)) return 'dégâts physiques';
  if (/roleRestriction/.test(code)) return 'support';
  if (/hit\.map/.test(code)) return '섐록, 호넷';
  return '12';
};
function instantiate(tl) {
  let s = '';
  tl.quasis.forEach((q, i) => { s += q.value.cooked; if (i < tl.expressions.length) s += sampleFor(tl.expressions[i]); });
  return s;
}
(function walk(n) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'CallExpression' && /addLog$/.test(src.slice(n.callee.start, n.callee.end))) {
    const a = n.arguments[0];
    if (a?.type === 'TemplateLiteral') samples.push([n.loc.start.line, instantiate(a)]);
    else if (a?.type === 'Literal') samples.push([n.loc.start.line, a.value]);
  }
  for (const k of Object.keys(n)) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v);
  }
})(ast);

const seen = new Set();
let checked = 0;
for (const [line, fr] of samples) {
  if (seen.has(fr)) continue;
  seen.add(fr); checked++;
  const out = t(fr);
  if (process.argv.includes('--show')) console.log(`${fr}\n  → ${out}`);
  if (FRENCH.test(out)) { console.log(`  [journal] game-state.js:${line}\n      FR : ${fr}\n      ${lang.toUpperCase()} : ${out}`); problems++; }
}
console.log(`\n${checked} messages du moteur vérifiés, ${problems} problème(s).`);
process.exitCode = problems ? 1 : 0;
