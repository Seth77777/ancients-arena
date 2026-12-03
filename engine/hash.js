// ============================================================
// HASH ZOBRIST DE L'ÉTAT (pour tables de transposition)
//
// Principe Zobrist : chaque « caractéristique » de l'état (clé, valeur) reçoit une clé
// pseudo-aléatoire, et le hash est la combinaison commutative de ces clés. Ici les clés ne
// viennent pas d'une table pré-tirée (l'état a des centaines de champs hétérogènes) mais d'une
// fonction de mélange (murmur3 fmix) appliquée à (hash du nom de champ, hash de la valeur) —
// équivalent à une table Zobrist infinie et déterministe.
//
// - Objets / Set : combinaison commutative (somme mod 2^32) → indépendante de l'ordre
//   d'insertion des clés (deux états égaux construits différemment ont le même hash).
// - Tableaux : combinaison dépendante de l'ordre.
// - Références à un héros (objet portant `instanceId`) hors de sa place canonique
//   (players[i].heroes[j]) : hachées par identifiant, ce qui casse les cycles.
// - Champs ignorés : journal, crochets UI/stats, RNG (deux états identiques au RNG près sont
//   stratégiquement équivalents), timer, sélections d'interface.
//
// Calcul à la demande (non incrémental : les règles mutent l'état en des centaines d'endroits).
// Deux lanes 32 bits indépendantes → hash 53 bits renvoyé sous forme de nombre (clé de Map).
// ============================================================

const IGNORED_STATE_KEYS = new Set([
  'ui', 'stats', 'rng', 'log', 'logIndex', 'logEnabled', '_timerHandle', '_guestTimerHandle',
  'timeLeft', 'timerPaused', 'actionMode', 'selectedSpell', 'selectedWolf', 'pushTarget',
  'windGlyphTarget', '_undoStack', 'actionLog', 'seed', 'setup',
]);

function fmix(h) {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// Hash de chaîne (FNV-1a 32 bits) mis en cache : les noms de champs reviennent sans cesse.
const strCache = new Map();
function strHash(s) {
  let h = strCache.get(s);
  if (h !== undefined) return h;
  h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h >>>= 0;
  if (strCache.size < 100000) strCache.set(s, h);
  return h;
}

// Sels des deux lanes et des types
const SALT_B = 0x9e3779b9;
const T_NULL = 0x1b873593, T_UNDEF = 0x2c1b3c6d, T_TRUE = 0x297a2d39, T_FALSE = 0x5a47b1c3;
const T_ARR = 0x68e31da4, T_SET = 0x1d8e4e27, T_OBJ = 0x7fb5d329, T_MAP = 0x3b9aca07, T_REF = 0x4cf5ad43;

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

// Résultat courant des deux lanes (évite d'allouer un tableau par appel)
let A = 0, B = 0;

function hashValue(v, depth, allowHero) {
  if (depth > 64) throw new Error('hash : profondeur excessive (cycle non géré ?)');
  switch (typeof v) {
    case 'number':
      if (Number.isInteger(v) && v >= -0x80000000 && v <= 0x7fffffff) {
        A = fmix(v ^ 0x3c6ef372); B = fmix(v ^ SALT_B ^ 0x5bd1e995);
      } else {
        f64[0] = v;
        A = fmix(u32[0] ^ fmix(u32[1])); B = fmix(u32[1] ^ SALT_B ^ fmix(u32[0] + 1));
      }
      return;
    case 'string': { const h = strHash(v); A = fmix(h ^ 0x6a09e667); B = fmix(h ^ SALT_B ^ 0xbb67ae85); return; }
    case 'boolean': A = v ? T_TRUE : T_FALSE; B = fmix(A ^ SALT_B); return;
    case 'undefined': A = T_UNDEF; B = fmix(A ^ SALT_B); return;
    case 'function': A = 0; B = 0; return;
  }
  if (v === null) { A = T_NULL; B = fmix(A ^ SALT_B); return; }

  // Données statiques gelées (sorts, zones) : hash calculé une fois puis mis en cache
  if (Object.isFrozen(v)) {
    const c = frozenCache.get(v);
    if (c !== undefined) { A = c[0]; B = c[1]; return; }
    hashUnfrozen(v, depth, allowHero);
    frozenCache.set(v, [A, B]);
    return;
  }
  hashUnfrozen(v, depth, allowHero);
}

const frozenCache = new WeakMap();

function hashUnfrozen(v, depth, allowHero) {
  if (!allowHero && typeof v.instanceId === 'string') {
    const h = strHash(v.instanceId);
    A = fmix(h ^ T_REF); B = fmix(h ^ T_REF ^ SALT_B);
    return;
  }

  if (Array.isArray(v)) {
    let a = T_ARR ^ v.length, b = fmix(T_ARR ^ SALT_B ^ v.length);
    for (let i = 0; i < v.length; i++) {
      hashValue(v[i], depth + 1, false);
      a = fmix(Math.imul(a, 31) + A); b = fmix(Math.imul(b, 37) + B);
    }
    A = a; B = b;
    return;
  }
  if (v instanceof Set) {
    let a = 0, b = 0;
    for (const e of v) { hashValue(e, depth + 1, false); a = (a + A) | 0; b = (b + B) | 0; }
    A = fmix(a ^ T_SET); B = fmix(b ^ T_SET ^ SALT_B);
    return;
  }
  if (v instanceof Map) {
    let a = 0, b = 0;
    for (const [k, e] of v) {
      hashValue(k, depth + 1, false); const ka = A, kb = B;
      hashValue(e, depth + 1, false);
      a = (a + fmix(ka ^ Math.imul(A, 0xcc9e2d51))) | 0; b = (b + fmix(kb ^ Math.imul(B, 0x1b873593))) | 0;
    }
    A = fmix(a ^ T_MAP); B = fmix(b ^ T_MAP ^ SALT_B);
    return;
  }
  // Objet : somme commutative des (clé, valeur)
  let a = 0, b = 0;
  for (const k in v) {
    const e = v[k];
    if (e === undefined || typeof e === 'function') continue; // undefined ≡ champ absent
    hashValue(e, depth + 1, false);
    const kh = strHash(k);
    a = (a + fmix(kh ^ Math.imul(A, 0xcc9e2d51))) | 0;
    b = (b + fmix(kh ^ SALT_B ^ Math.imul(B, 0x1b873593))) | 0;
  }
  A = fmix(a ^ T_OBJ); B = fmix(b ^ T_OBJ ^ SALT_B);
}

/** Hash 53 bits de l'état de jeu (nombre entier, utilisable comme clé de Map). */
export function hashGameState(state) {
  let a = 0, b = 0;
  for (const k in state) {
    if (IGNORED_STATE_KEYS.has(k)) continue;
    const e = state[k];
    if (e === undefined || typeof e === 'function') continue;
    if (k === 'creeps' || k === 'towers') {
      // Creeps et tours (patch 1.4) : hachés en entier ici (ils portent un instanceId comme les héros)
      let ca = T_ARR ^ e.length, cb = fmix(T_ARR ^ SALT_B ^ e.length);
      for (let i = 0; i < e.length; i++) {
        hashValue(e[i], 0, true);
        ca = fmix(Math.imul(ca, 31) + A); cb = fmix(Math.imul(cb, 37) + B);
      }
      A = ca; B = cb;
    } else if (k === 'players') {
      // Héros hachés en entier à leur place canonique ; partout ailleurs, par identifiant.
      let pa = 0, pb = 0;
      for (let pi = 0; pi < e.length; pi++) {
        const p = e[pi];
        for (let hi = 0; hi < p.heroes.length; hi++) {
          hashValue(p.heroes[hi], 0, true);
          pa = fmix(Math.imul(pa, 31) + A); pb = fmix(Math.imul(pb, 37) + B);
        }
        pa = fmix(pa ^ (pi + 1)); pb = fmix(pb ^ (pi + 7));
      }
      A = pa; B = pb;
    } else {
      hashValue(e, 0, false);
    }
    const kh = strHash(k);
    a = (a + fmix(kh ^ Math.imul(A, 0xcc9e2d51))) | 0;
    b = (b + fmix(kh ^ SALT_B ^ Math.imul(B, 0x1b873593))) | 0;
  }
  // 21 bits de la lane B + 32 bits de la lane A = 53 bits exacts en double
  return (fmix(b) & 0x1fffff) * 0x100000000 + fmix(a);
}
