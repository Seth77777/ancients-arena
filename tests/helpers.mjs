// Outils communs aux tests du moteur.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { Rng } from '../engine/index.js';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Politique aléatoire de test : pioche une action pseudo-légale ; END_TURN avec une
 * probabilité fixe pour que les tours avancent. Ne joue que des actions acceptées.
 * `onApplied(action)` est appelé après chaque action acceptée.
 */
export function randomPlayout(g, seed, { maxActions = 4000, endTurnProb = 0.2, onApplied, accept } = {}) {
  const rng = new Rng(seed);
  let n = 0;
  while (!g.isTerminal() && n < maxActions) {
    const acts = g.legalActions({ excludeGeneric: true });
    let a = null;
    if (g.phase === 'playing' && rng.next() < endTurnProb) a = acts[0];
    for (let tries = 0; !a && tries < 30; tries++) {
      const c = acts[rng.int(acts.length)];
      if (!accept || accept(c)) a = c;
    }
    a ??= acts[0];
    const ok = g.apply(a);
    if (ok) { n++; if (onApplied) onApplied(a); }
  }
  return n;
}

/**
 * Charge l'ANCIEN moteur (copie figée de js/game.js + données, scripts classiques) dans un
 * contexte vm isolé, avec Math.random remplacé par le même RNG à graine que le nouveau moteur.
 */
export function loadLegacy(seed) {
  const rng = new Rng(seed);
  const SeededMath = Object.create(Math);
  SeededMath.random = () => rng.next();
  const noop = () => {};
  const stats = new Proxy({}, { get: (_, k) => (k === 'getCurDamage' || k === 'getCurHeals') ? () => 0 : noop });
  const ctx = {
    console, JSON, Date, Set, Map, Object, Array, Number, String, Boolean, Error, Symbol,
    Math: SeededMath,
    window: {},
    Stats: stats,
    MatchHistory: { save: noop },
    setInterval: () => 1, clearInterval: noop, setTimeout: () => 1, clearTimeout: noop,
  };
  vm.createContext(ctx);
  for (const f of ['runes', 'heroes', 'equipment', 'game']) {
    const file = path.join(ROOT, 'tests', 'fixtures', 'legacy', f + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: 'legacy/' + f + '.js' });
  }
  const LegacyGameState = vm.runInContext('GameState', ctx);
  return { state: new LegacyGameState(), rng };
}
