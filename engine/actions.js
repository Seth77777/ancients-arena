// ============================================================
// MACRO-ACTIONS : génération (legalActions) et application (applyAction)
//
// Format des actions (objets JSON simples, sérialisables tels quels dans les replays) :
//   { type: 'BAN',       hero }                      draft — bannir un type de héros
//   { type: 'PICK',      hero, rune }                draft — choisir un héros + sa rune
//   { type: 'BUY',       item }                      shop (uniquement avant toute action du tour)
//   { type: 'SELL',      item }                      shop
//   { type: 'UNDO_BUY' }                             annule le dernier achat (rien fait depuis ; pas dans legalActions)
//   { type: 'MOVE_TO',   x, y }                      déplacement complet (chemin calculé par Dijkstra)
//   { type: 'ATTACK',    target }                    attaque de base (target = instanceId)
//   { type: 'CAST',      spell, target?, x?, y?, dx?, dy? }  sort (cible héros, case, ou rien)
//   { type: 'WOLF_MOVE', wolf, x, y }                déplacement d'un loup de Noyala
//   { type: 'END_TURN' }
//
// La génération reproduit ce que l'interface permet de faire (mêmes cibles surlignées, mêmes
// conditions d'ouverture du shop...). Les sorts ont plus d'une centaine de conditions d'échec
// internes : comme les moteurs d'échecs, legalActions() renvoie des coups PSEUDO-LÉGAUX pour
// CAST (apply() renvoie false et ne modifie pas l'état si les règles refusent), et
// legalActions({ strict: true }) filtre ces coups en les essayant sur des clones.
// ============================================================

import { MAX_ACTIONS, isWall, NULL_STATS } from './game-state.js';
import { cloneGameState, restoreFrom } from './clone.js';
import { HERO_TYPES } from './data/heroes.js';
import { EQUIPMENT } from './data/equipment.js';
import { RUNE_LIST } from './data/runes.js';

// Catégories de ciblage, identiques à js/input.js (clic sur la carte en mode sort)
export const INSTANT_TARGET_TYPES = new Set(['self', 'no_target', 'pm_sacrifice', 'pibot_w']);
export const HERO_TARGET_TYPES = new Set(['enemy_hero', 'swap_enemy', 'ally_hero', 'swap_ally',
  'dash_to_enemy', 'dash_to_ally', 'dash_behind_enemy', 'abyss_r', 'solo_recall',
  'fenino_q', 'fenino_w', 'maahes_r', 'sylvia_w']);
export const CELL_TARGET_TYPES = new Set(['cell', 'zone', 'diamond_zone', 'stealth_dash', 'trap',
  'line_zone', 'place_glyph', 'cone_zone', 'bomb_zone', 'hate_wall', 'lame_eau', 'abyss_w',
  'faena_w', 'faena_r', 'pibot_r', 'noyala_q', 'noyala_r', 'egnamita_w', 'velna_q', 'velna_w',
  'velna_r', 'maahes_q', 'sylvia_q', 'zaler_r', 'nova_q', 'nova_wall', 'nova_r', 'aegis_q', 'aegis_r']);
const DASH_TYPES = new Set(['stealth_dash', 'dash_to_enemy', 'dash_to_ally', 'dash_behind_enemy',
  'swap_enemy', 'swap_ally', 'faena_w', 'pibot_w', 'fenino_q', 'fenino_w', 'velna_q', 'maahes_q',
  'maahes_r', 'sylvia_q']);
const DIRS = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];

// Héros génériques (sans kit personnalisé, nom « Solo 8 »...) : draftables par les humains,
// exclus du draft de l'IA (décision utilisateur, voir CLAUDE.md).
export const GENERIC_HERO_RE = /^(Solo|ROAM|Mage|DPT|Support) \d+$/;
export function isGenericHero(typeId) {
  const t = HERO_TYPES[typeId];
  return !!t && GENERIC_HERO_RE.test(t.name);
}

// Objets achetables par l'interface (les formes transformées sont notBuyable)
const BUYABLE_ITEMS = () => Object.keys(EQUIPMENT).filter(id => !EQUIPMENT[id].notBuyable);
let _buyableCache = null;

const END_TURN = Object.freeze({ type: 'END_TURN' });

// ── Conditions recopiées des méthodes de règles (mêmes tests, sans mutation) ──

/**
 * buyItem() réussirait-il ? Mêmes vérifications que buyItem (toutes doivent passer), réordonnées
 * de la moins chère à la plus chère : le coût d'achat vaut au moins combineCost, ce qui écarte
 * la plupart des objets sans parcourir les recettes.
 */
export function canBuyItem(g, itemId) {
  const item = EQUIPMENT[itemId];
  const hero = g.currentHero;
  if (!item || !hero || item.notBuyable) return false;
  if (!g.canBuy || g.actionsUsed >= MAX_ACTIONS) return false;
  if (item.roleRestriction && hero.roleId !== item.roleRestriction) return false;
  if (hero.gold < item.combineCost) return false;
  if (item.isStarter && hero.items.some(id => EQUIPMENT[id]?.isStarter)) return false;
  if (hero.gold < g.getBuyCost(hero, itemId)) return false;
  const slotsFreed = g._slotsFreedRecursive([...hero.items], item.recipe);
  const owned2 = [...hero.items];
  const bootsFreed = item.recipe.reduce((n, cId) => {
    const idx = owned2.indexOf(cId);
    if (idx !== -1) { owned2.splice(idx, 1); return n + (EQUIPMENT[cId]?.isBoots ? 1 : 0); }
    return n;
  }, 0);
  const bootsInInv = hero.items.filter(id => EQUIPMENT[id]?.isBoots).length;
  if (item.isBoots && bootsInInv - bootsFreed >= 1) return false;
  if (hero.items.length - slotsFreed >= 6) return false;
  return true;
}

/** Pré-conditions communes de castSpell() (avant le ciblage). */
function canStartCast(g, hero, spell) {
  if (spell.autoCast) return false;   // sort automatique (Statue magique de Voodoo) : jamais lancé à la main
  const used = typeof g.spellsUsed[spell.id] === 'number' ? g.spellsUsed[spell.id] : (g.spellsUsed[spell.id] ? 999 : 0);
  if (used >= g.spellMaxUses(hero, spell)) return false;
  const recallReact = spell.id === 'solo_recall' && hero.soloRecallActive;
  if (spell.id === 'hornet_q') {
    const marked = Object.values(hero.hornetHarpoonedTargets || {}).some(exp => exp > g.globalTurn);
    if (!marked && hero.cooldowns[spell.id] > 0) return false;
  } else if (!recallReact && hero.cooldowns[spell.id] > 0) {
    return false;
  }
  const cost = spell.manaCost;   // (1.7.0 : plus de réduction de coût du Sceptre de l'Ange)
  if (!recallReact && hero.currentMana < cost) return false;
  if (g.actionsUsed >= MAX_ACTIONS) return false;
  if (hero.mutedThisTurn || (hero.statusEffects || []).some(e => e.type === 'mute')) return false;
  if ((hero.rootTurns || 0) > 0 && DASH_TYPES.has(spell.targetType)) return false;
  return true;
}

function pushCastActions(g, hero, spell, out) {
  const tt = spell.targetType;
  if (INSTANT_TARGET_TYPES.has(tt) || (tt === 'solo_recall' && hero.soloRecallActive)) {
    out.push({ type: 'CAST', spell: spell.id });
    return;
  }
  // Lance Soyeuse : avec une marque active, l'interface la relance directement sur la cible marquée
  if (spell.id === 'hornet_q') {
    const marked = g._getEnemies(hero.playerIdx)
      .find(h => (hero.hornetHarpoonedTargets?.[h.instanceId] || 0) > g.globalTurn);
    if (marked) { out.push({ type: 'CAST', spell: spell.id, target: marked.instanceId }); return; }
  }
  if (tt === 'push_enemy') {
    // 1er clic : ennemi à portée ; 2e clic : direction cardinale
    for (const e of g._getEnemies(hero.playerIdx)) {
      if (!e.position || g._manhattan(hero.position, e.position) > spell.range) continue;
      for (const d of DIRS) out.push({ type: 'CAST', spell: spell.id, target: e.instanceId, dx: d.dx, dy: d.dy });
    }
    return;
  }
  const enemies = g._getEnemies(hero.playerIdx);
  if (tt === 'wind_glyph') {
    // 1er clic : case cardinale à portée (hors mur) ; 2e clic : direction de la poussée.
    // castSpell échoue s'il n'y a aucun ennemi dans le losange autour de la case.
    const p = hero.position, zs = spell.glyphZoneSize ?? 1;
    for (const d0 of DIRS) for (let dist = 1; dist <= spell.range; dist++) {
      const x = p.x + d0.dx * dist, y = p.y + d0.dy * dist;
      if (isWall(x, y)) continue;
      if (!enemies.some(e => e.position && Math.abs(e.position.x - x) + Math.abs(e.position.y - y) <= zs)) continue;
      for (const d of DIRS) out.push({ type: 'CAST', spell: spell.id, x, y, dx: d.dx, dy: d.dy });
    }
    return;
  }
  const tg = g.getSpellTargets(spell) || {};
  if (HERO_TARGET_TYPES.has(tt)) {
    for (const h of tg.heroes || []) if (h && h.instanceId) out.push({ type: 'CAST', spell: spell.id, target: h.instanceId });
    return;
  }
  if (!CELL_TARGET_TYPES.has(tt)) return;

  // Cône / ligne : castSpell ne retient de la case visée que la DIRECTION (toutes les cases
  // d'une même direction produisent exactement le même coup — vérifié par les tests). Une
  // seule action par direction, et seulement si au moins un ennemi est touché (sinon échec).
  if (tt === 'cone_zone' || tt === 'line_zone') {
    // Représentant de chaque direction : la case de l'axe la plus proche (reste dans la portée
    // même réduite par une Malédiction).
    const p = hero.position;
    const best = new Map();
    for (const c of tg.cells || []) {
      const ddx = c.x - p.x, ddy = c.y - p.y;
      if ((ddx !== 0) === (ddy !== 0)) continue; // le cône/la ligne exige une case dans l'axe
      const dk = Math.sign(ddx) * 3 + Math.sign(ddy);
      const d = Math.abs(ddx) + Math.abs(ddy);
      const cur = best.get(dk);
      if (!cur || d < cur.d) best.set(dk, { c, d, fdx: Math.sign(ddx), fdy: Math.sign(ddy) });
    }
    for (const { c, fdx, fdy } of best.values()) {
      if (!directionalHitsEnemy(spell, tt, p, fdx, fdy, enemies)) continue;
      out.push({ type: 'CAST', spell: spell.id, x: c.x, y: c.y });
    }
    return;
  }
  // Nova R : seule la lane compte → une action par lane (première case de la lane)
  if (tt === 'nova_r') {
    const seen = new Set();
    for (const c of tg.cells || []) {
      const lane = g._novaLaneAt(c);
      if (!lane || seen.has(lane)) continue;
      seen.add(lane);
      out.push({ type: 'CAST', spell: spell.id, x: c.x, y: c.y });
    }
    return;
  }
  for (const c of tg.cells || []) {
    if (cellCastCertainlyFails(g, hero, spell, tt, c.x, c.y, enemies)) continue;
    out.push({ type: 'CAST', spell: spell.id, x: c.x, y: c.y });
  }
}

/**
 * (Tests) Toutes les cibles qu'un humain peut viser pour ce sort, SANS pré-filtre ni fusion :
 * cases surlignées par getSpellTargets, ou cases cardinales × directions pour wind_glyph.
 */
export function rawCastCandidates(g, spell) {
  const hero = g.currentHero, tt = spell.targetType, out = [];
  if (tt === 'wind_glyph') {
    const p = hero.position;
    for (const d0 of DIRS) for (let dist = 1; dist <= spell.range; dist++) {
      const x = p.x + d0.dx * dist, y = p.y + d0.dy * dist;
      if (!isWall(x, y)) for (const d of DIRS) out.push({ type: 'CAST', spell: spell.id, x, y, dx: d.dx, dy: d.dy });
    }
    return out;
  }
  if (!CELL_TARGET_TYPES.has(tt)) return out;
  for (const c of (g.getSpellTargets(spell) || {}).cells || []) out.push({ type: 'CAST', spell: spell.id, x: c.x, y: c.y });
  return out;
}

// Le cône/la ligne partant de p dans la direction (fdx, fdy) touche-t-il un ennemi ?
// (mêmes formules que castSpell, cas 'cone_zone' et 'line_zone')
function directionalHitsEnemy(spell, tt, p, fdx, fdy, enemies) {
  for (const e of enemies) {
    const q = e.position;
    if (!q) continue;
    if (tt === 'cone_zone') {
      const fwd = fdx !== 0 ? (q.x - p.x) * fdx : (q.y - p.y) * fdy;
      const lat = fdx !== 0 ? Math.abs(q.y - p.y) : Math.abs(q.x - p.x);
      if (fwd >= 1 && fwd <= spell.range && lat <= fwd && !isWall(q.x, q.y)) return true;
    } else {
      // ligne : pas minRange..maxRange, arrêt au bord de la carte
      const lat = fdx !== 0 ? q.y - p.y : q.x - p.x;
      const fwd = fdx !== 0 ? (q.x - p.x) * fdx : (q.y - p.y) * fdy;
      if (lat === 0 && fwd >= spell.minRange && fwd <= spell.maxRange) return true;
    }
  }
  return false;
}

/**
 * Le sort lancé sur la case (x, y) échouera-t-il À COUP SÛR ? Reprend uniquement des
 * contrôles d'échec précoces de castSpell (« aucune cible dans la zone », portée), effectués
 * avant tout effet. En cas de doute → false (le coup reste proposé, apply() tranchera).
 */
function cellCastCertainlyFails(g, hero, spell, tt, x, y, enemies) {
  switch (tt) {
    case 'zone': {
      const sz = spell.zone.size;
      // Penelope Q (1.7.0) : le carré doit contenir un allié
      if (spell.allyShieldSquare) return !g._getAllies(hero.playerIdx).some(a =>
        a.position && Math.abs(a.position.x - x) <= sz && Math.abs(a.position.y - y) <= sz);
      return !enemies.some(e => Math.abs(e.position.x - x) <= sz && Math.abs(e.position.y - y) <= sz);
    }
    case 'egnamita_w':
      return !enemies.some(e => e.position && Math.abs(e.position.x - x) + Math.abs(e.position.y - y) <= 2);
    case 'faena_r':
      if (g._manhattan(hero.position, { x, y }) > spell.range) return true;
      return !enemies.some(e => Math.abs(e.position.x - x) + Math.abs(e.position.y - y) <= 1);
    case 'diamond_zone': {
      if (!spell.allyShield) return false;
      const sz = spell.zone?.size ?? 2;
      const inZone = h => h.position && Math.abs(h.position.x - x) + Math.abs(h.position.y - y) <= sz;
      return !g._getAllies(hero.playerIdx).some(inZone) && !enemies.some(inZone);
    }
  }
  return false;
}

/**
 * Actions jouables dans l'état courant.
 * @param {object} [opts]
 * @param {boolean} [opts.strict=false]       ne garder que les CAST réellement acceptés (essai sur clone)
 * @param {boolean} [opts.excludeGeneric=false] draft : ignorer les héros génériques (IA)
 */
export function legalActions(g, opts = {}) {
  const out = [];
  if (g.phase === 'gameover') return out;

  if (g.phase === 'draft') {
    const d = g.draft;
    for (const id of Object.keys(HERO_TYPES)) {
      if (g._isUnavailable(id)) continue;
      if (opts.excludeGeneric && isGenericHero(id)) continue;
      if (d.phase === 'ban') out.push({ type: 'BAN', hero: id });
      else for (const r of RUNE_LIST) out.push({ type: 'PICK', hero: id, rune: r.id });
    }
    return out;
  }

  const hero = g.currentHero;
  if (!hero) return out;
  out.push(END_TURN);
  // Héros mort pendant son propre tour (piège, dégâts de zone...) : il ne peut que finir le tour
  if (!hero.isAlive || !hero.position) return out;

  // Shop (ouvert seulement tant qu'aucune action n'a été faite ce tour)
  if (g.canBuy && g.actionsUsed < MAX_ACTIONS) {
    for (const id of (_buyableCache ??= BUYABLE_ITEMS())) if (canBuyItem(g, id)) out.push({ type: 'BUY', item: id });
    for (const id of new Set(hero.items)) out.push({ type: 'SELL', item: id });
  }

  if (g.actionsUsed < MAX_ACTIONS) {
    // Déplacement (zone « amour fou » : déplacement aléatoire forcé, une seule action possible)
    if (!(hero.rootTurns > 0) && g.movementLeft > 0) {
      if (inAmourFouZone(g, hero)) out.push({ type: 'MOVE_TO', x: hero.position.x, y: hero.position.y });
      else for (const c of g.getReachableCells()) out.push({ type: 'MOVE_TO', x: c.x, y: c.y });
    }
    // Attaque de base
    if (g.autoAttacksUsed < g.autoAttacksAllowed) {
      const layia = hero.passive === 'layia_passive';
      for (const t of g.getAttackTargets()) {
        if (layia || g._hasLineOfSight(hero.position, t.position)) out.push({ type: 'ATTACK', target: t.instanceId });
      }
    }
    // Sorts
    for (const spell of hero.spells) if (canStartCast(g, hero, spell)) pushCastActions(g, hero, spell, out);
    // Loups de Noyala appartenant au héros courant
    for (const w of g.noyalaWolves || []) {
      if (w.ownerInstanceId !== hero.instanceId || w.pmLeft <= 0) continue;
      for (const c of g.getWolfReachableCells(w)) out.push({ type: 'WOLF_MOVE', wolf: w.id, x: c.x, y: c.y });
    }
  }

  if (!opts.strict) return out;
  return out.filter(a => a.type !== 'CAST' || g.clone().apply(a));
}

function inAmourFouZone(g, hero) {
  return g.amourFouZones.some(z =>
    hero.playerIdx !== z.caster.playerIdx &&
    Math.abs(hero.position.x - z.cx) + Math.abs(hero.position.y - z.cy) <= z.size);
}

function heroById(g, id) {
  for (const p of g.players) for (const h of p.heroes) if (h && h.instanceId === id) return h;
  return null;
}

/**
 * Applique une action. Renvoie true si les règles l'ont acceptée, false sinon
 * (dans ce cas l'état n'est pas modifié, hormis le journal texte).
 * opts.trusted (ou atomic=false) : pas d'instantané avant un CAST. À utiliser quand l'action
 * est déjà connue comme acceptée, ou quand l'état peut être jeté si elle est refusée (ex. : la
 * recherche applique chaque coup sur un clone qui devient l'état enfant). Gain : un clone
 * complet par CAST.
 */
export function applyAction(g, a, opts) {
  if (!a || g.phase === 'gameover') return false;
  if (g.phase === 'draft') {
    if (a.type === 'BAN') return g.banHero(a.hero);
    if (a.type === 'PICK') return !!a.rune && !!RUNE_LIST.find(r => r.id === a.rune) && g.pickHeroWithRune(a.hero, a.rune);
    return false;
  }
  const hero = g.currentHero;
  if (!hero) return false;
  switch (a.type) {
    case 'END_TURN':
      g.endHeroTurn();
      return true;
    case 'BUY':
      return canBuyItem(g, a.item) && g.buyItem(a.item);
    case 'SELL':
      if (!g.canBuy || g.actionsUsed >= MAX_ACTIONS) return false;
      return g.sellItem(a.item);
    case 'UNDO_BUY':
      return g.undoBuy();
    case 'MOVE_TO':
      return g.moveHero(a.x, a.y);
    case 'ATTACK': {
      const t = heroById(g, a.target);
      if (!t || !t.isAlive || !t.position) return false;
      return g.autoAttack(t);
    }
    case 'CAST': {
      const spell = hero.spells.find(s => s.id === a.spell);
      if (!spell) return false;
      let target = null;
      if (a.target !== undefined) {
        const t = heroById(g, a.target);
        if (!t || !t.isAlive || !t.position) return false;
        target = { hero: t };
        if (a.dx !== undefined) { target.dx = a.dx; target.dy = a.dy; }
      } else if (a.x !== undefined) {
        target = { x: a.x, y: a.y };
        if (a.dx !== undefined) { target.dx = a.dx; target.dy = a.dy; }
      }
      // Un sort refusé ne doit laisser AUCUNE trace. Or castSpell peut échouer après avoir déjà
      // modifié l'état (drapeaux _toucherMagiqueReady/_spellDmgContext, et au moins un vrai effet :
      // le DoT de Torche Sombre posé par un « Changement de proie » refusé). Les règles ne sont
      // pas modifiées : on prend un instantané et on le restaure en cas de refus.
      if (opts && (opts.atomic === false || opts.trusted)) return g.castSpell(spell, target);
      const snap = cloneGameState(g, NULL_STATS);
      const ok = g.castSpell(spell, target);
      if (!ok) restoreFrom(g, snap);
      return ok;
    }
    case 'WOLF_MOVE': {
      const w = (g.noyalaWolves || []).find(x => x.id === a.wolf);
      if (!w || w.ownerInstanceId !== hero.instanceId || w.pmLeft <= 0 || g.actionsUsed >= MAX_ACTIONS) return false;
      return g._wolfMove(w, a.x, a.y);
    }
  }
  return false;
}

/** Libellé court et lisible d'une action (logs, Labo IA). */
export function actionToString(a) {
  switch (a.type) {
    case 'END_TURN': return 'END_TURN';
    case 'BAN': return `BAN ${a.hero}`;
    case 'PICK': return `PICK ${a.hero} [${a.rune}]`;
    case 'BUY': return `BUY ${a.item}`;
    case 'SELL': return `SELL ${a.item}`;
    case 'UNDO_BUY': return 'UNDO_BUY';
    case 'MOVE_TO': return `MOVE_TO (${a.x},${a.y})`;
    case 'ATTACK': return `ATTACK ${a.target}`;
    case 'WOLF_MOVE': return `WOLF_MOVE ${a.wolf} → (${a.x},${a.y})`;
    case 'CAST': {
      const tgt = a.target !== undefined ? ` → ${a.target}` : a.x !== undefined ? ` → (${a.x},${a.y})` : '';
      const dir = a.dx !== undefined ? ` dir(${a.dx},${a.dy})` : '';
      return `CAST ${a.spell}${tgt}${dir}`;
    }
  }
  return JSON.stringify(a);
}
