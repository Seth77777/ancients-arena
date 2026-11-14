// ============================================================
// CLONAGE PROFOND RAPIDE DE L'ÉTAT
// Pas de JSON : copie récursive de Array / Set / Map / objets simples.
//
// Références partagées : le code des règles compare des identités de HÉROS (`hero ===
// g.ownerHero`, `dot.caster`, `currentHero`, `z.caster`...). Les héros (objets portant un
// `instanceId`) sont donc copiés une seule fois et toutes leurs références pointent vers la même
// copie. Aucun autre objet n'est partagé entre deux endroits de l'état (vérifié par le test
// « aliasing » et par tools/check-aliasing.js) : on économise ainsi une table de
// correspondance sur les ~600 objets d'un état.
// Les objets gelés (sorts, zones : données statiques) sont partagés, jamais copiés.
// ============================================================

// Champs de GameState jamais copiés tels quels (crochets externes, timers, journal,
// historique d'actions de la partie réelle — inutile et coûteux dans un clone)
const SKIP_KEYS = new Set(['ui', 'stats', 'rng', 'log', '_timerHandle', '_guestTimerHandle', '_undoStack', 'actionLog']);

/**
 * Copie profonde d'une valeur. `heroes` (Map original → copie) garantit l'unicité des héros.
 */
export function deepClone(v, heroes) {
  if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v;
  const proto = Object.getPrototypeOf(v);
  if (proto === Object.prototype) {
    const isHero = typeof v.instanceId === 'string';
    if (isHero) {
      const c = heroes.get(v);
      if (c !== undefined) return c;
    }
    // Le spread natif est la copie superficielle la plus rapide et conserve le mode
    // « propriétés rapides » de V8 ; on remplace ensuite les champs objets par leur copie.
    const out = { ...v };
    if (isHero) heroes.set(v, out);
    for (const k in out) {
      const e = out[k];
      if (e !== null && typeof e === 'object') out[k] = deepClone(e, heroes);
    }
    return out;
  }
  if (Array.isArray(v)) {
    const n = v.length;
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const e = v[i];
      out[i] = (e === null || typeof e !== 'object') ? e : deepClone(e, heroes);
    }
    return out;
  }
  if (v instanceof Set) {
    const out = new Set();
    for (const e of v) out.add(deepClone(e, heroes));
    return out;
  }
  if (v instanceof Map) {
    const out = new Map();
    for (const [k, e] of v) out.set(deepClone(k, heroes), deepClone(e, heroes));
    return out;
  }
  // Instance d'une autre classe (n'existe pas dans l'état actuel) : même prototype
  const out = Object.create(proto);
  for (const k in v) out[k] = deepClone(v[k], heroes);
  return out;
}

/**
 * Diagnostic : liste les objets non gelés atteignables par plusieurs chemins (hors héros,
 * légitimement référencés de partout). Renvoie des descriptions « chemin1 ≡ chemin2 ».
 */
export function findAliases(state) {
  const firstPath = new Map();
  const out = [];
  const walk = (v, path, depth) => {
    if (v === null || typeof v !== 'object' || Object.isFrozen(v) || depth > 40) return;
    const isHero = typeof v.instanceId === 'string';
    const p0 = firstPath.get(v);
    if (p0 !== undefined) {
      if (!isHero) out.push(`${p0} ≡ ${path}`.replace(/\.\d+/g, '[i]'));
      return;
    }
    firstPath.set(v, path);
    if (v instanceof Set || v instanceof Map) { let i = 0; for (const e of v.values()) walk(e, `${path}{${i++}}`, depth + 1); return; }
    for (const k in v) walk(v[k], `${path}.${k}`, depth + 1);
  };
  state.players.forEach((p, pi) => p.heroes.forEach((h, hi) => walk(h, `players.${pi}.heroes.${hi}`, 0)));
  for (const k in state) if (!SKIP_KEYS.has(k) && k !== 'players') walk(state[k], k, 0);
  return [...new Set(out)];
}

/**
 * Remet `target` dans l'état de l'instantané `snap` (obtenu par cloneGameState), en conservant
 * les crochets et l'historique propres à `target` (ui, stats, journal, actions enregistrées).
 * L'instantané est consommé (ses objets deviennent ceux de target).
 */
export function restoreFrom(target, snap) {
  const keep = {
    ui: target.ui, stats: target.stats, log: target.log, logEnabled: target.logEnabled,
    _undoStack: target._undoStack, actionLog: target.actionLog,
    _timerHandle: target._timerHandle, _guestTimerHandle: target._guestTimerHandle,
  };
  // Pas de `delete` (repasserait l'objet en mode dictionnaire, lent) : les champs apparus
  // depuis l'instantané sont remis à undefined, équivalent à « absent » pour les règles.
  for (const k in target) if (!(k in snap) && !(k in keep)) target[k] = undefined;
  for (const k in snap) target[k] = snap[k];
  Object.assign(target, keep);
}

/**
 * Clone un GameState : nouvel état indépendant, même prototype, même RNG (état copié),
 * sans interface ni statistiques branchées et sans journal (simulation).
 */
export function cloneGameState(src, NULL_STATS) {
  const heroes = new Map();
  const out = Object.create(Object.getPrototypeOf(src));
  // Héros d'abord, à leur place canonique (le reste de l'état y fait référence)
  for (const k in src) {
    if (SKIP_KEYS.has(k)) continue;
    const e = src[k];
    out[k] = (e === null || typeof e !== 'object') ? e : (k === 'players' ? e.map(p => deepClone(p, heroes)) : undefined);
  }
  for (const k in src) {
    if (SKIP_KEYS.has(k) || k === 'players') continue;
    const e = src[k];
    if (e !== null && typeof e === 'object') out[k] = deepClone(e, heroes);
  }
  out.ui = null;
  out.stats = NULL_STATS;
  out.rng = src.rng.clone();
  out.log = [];
  out.logEnabled = false;
  out._timerHandle = null;
  out._guestTimerHandle = null;
  return out;
}
