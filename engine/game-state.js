// ============================================================
// MOTEUR — RÈGLES ET ÉTAT DU JEU (module ES, sans aucune dépendance au rendu)
// Utilisable tel quel dans Node et dans le navigateur. L'interface se branche via les
// crochets this.ui / this.stats ; l'API de recherche (clone, legalActions, apply...) est
// ajoutée par engine/api.js.
// ============================================================

import { HERO_TYPES, createHeroInstance } from './data/heroes.js';
import { EQUIPMENT } from './data/equipment.js';
import { RUNES } from './data/runes.js';
import { Rng } from './rng.js';
import { MAP_DATA } from './data/map.js';

// Collecteur de statistiques par défaut : ne fait rien (simulations).
export const NULL_STATS = Object.freeze({
  recordBan() {}, recordPick() {}, recordRunePick() {}, recordItemBought() {},
  addDamage() {}, addHeal() {}, addShield() {}, addManaSpent() {}, recordKDA() {},
  recordGameEnd() {}, getCurDamage() { return 0; }, getCurHeals() { return 0; },
});

// ============================================================
// CONSTANTS
// ============================================================

export const MAP_SIZE    = 30;
export const CELL_SIZE   = 34;
export const MAX_TURNS   = 100;
export const MAX_ACTIONS = 30;
export const TURN_TIME   = 120;
export const KILL_GOLD   = 200;
export const PASSIVE_GOLD = 200;
export const ZONE_GOLD   = 500;
export const START_GOLD  = 500;

export function buildZoneCells(x1, y1, x2, y2) {
  const cells = [];
  for (let x = x1; x <= x2; x++)
    for (let y = y1; y <= y2; y++)
      cells.push({ x, y });
  return cells;
}

// ============================================================
// MAP — WALLS, SPAWNS, DECORATIVE AREAS
// ============================================================

export function buildWallSet() {
  const set = new Set();
  // Outer border
  for (let i = 0; i < MAP_SIZE; i++) {
    set.add(`${i},0`); set.add(`${i},${MAP_SIZE - 1}`);
    set.add(`0,${i}`); set.add(`${MAP_SIZE - 1},${i}`);
  }
  // Murs intérieurs : carte de engine/data/map.js (éditeur tools/map-editor.html)
  MAP_DATA.walls.forEach(([x, y]) => set.add(`${x},${y}`));
  return set;
}
export const WALL_SET = buildWallSet();
// Grille des murs (même contenu que WALL_SET) : test en O(1) sans construire de chaîne.
// Hors carte → false, comme WALL_SET.has() qui ne contient que des cases de la carte.
export const WALL_GRID = new Uint8Array(MAP_SIZE * MAP_SIZE);
WALL_SET.forEach(k => { const [x, y] = k.split(',').map(Number); WALL_GRID[y * MAP_SIZE + x] = 1; });
export function isWall(x, y) {
  return x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE && WALL_GRID[y * MAP_SIZE + x] === 1;
}

// ── Recherche de chemin : tampons réutilisés (aucune allocation par appel) ──
const _N2 = MAP_SIZE * MAP_SIZE;
const _dist = new Int32Array(_N2);
const _block = new Uint8Array(_N2);   // 1 = héros, 2 = case interdite en plus (pièges...)
const _done = new Uint8Array(_N2);
const _INF = 0x3fffffff;
// Voisins dans l'ordre (dx, dy) du code d'origine ; coût 1 orthogonal, 2 diagonal
const _NB = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) _NB.push([dx, dy, (dx && dy) ? 2 : 1]);
// Pièges ennemis du héros qui se déplace (1 = piège), rempli par _markTrapCorners(). Un pas en
// diagonale ne peut pas se faufiler entre deux cases orthogonales bloquées dont au moins un piège
// ennemi (piège + piège, ou piège + mur) : une rangée de pièges en escalier ferme bien le passage
// (demandé par l'utilisateur, 1.4.0). Deux murs seuls : inchangé.
const _trapCorner = new Uint8Array(_N2);
let _trapCornerOn = false;
function _cornerCut(x, y, dx, dy, ghost) {
  if (!_trapCornerOn || !dx || !dy) return false;
  const a = y * MAP_SIZE + x + dx, b = (y + dy) * MAP_SIZE + x;
  const ta = _trapCorner[a], tb = _trapCorner[b];
  if (!ta && !tb) return false;
  return !!(ta || (!ghost && WALL_GRID[a] === 1)) && !!(tb || (!ghost && WALL_GRID[b] === 1));
}

// Zones à gold : cases de engine/data/map.js (patch 1.4.0)
const ZONE_NAMES = { N: 'Zone Nord', C: 'Zone Centre', S: 'Zone Sud' };
export const ZONES = ['N', 'C', 'S'].map(id => ({
  id, name: ZONE_NAMES[id],
  cells: MAP_DATA.zones[id].filter(([x, y]) => !isWall(x, y)).map(([x, y]) => ({ x, y })),
}));

export const ZONE_CELL_SET = new Set();
ZONES.forEach(z => z.cells.forEach(c => ZONE_CELL_SET.add(`${c.x},${c.y}`)));

// Partage pondéré de l'or d'une zone (patch 1.4.0), selon la case où le héros finit son tour :
//  - centre de la zone (cases « centers » de la carte) : 1,25 (+25 % par rapport à la zone de soin) ;
//  - côtés de la zone (entre le centre et la zone de soin) : 15 % de moins que le centre ;
//  - zone de soin de la lane : 1.
export const ZONE_CENTER_WEIGHT = 1.4;   // +40 % par rapport à la zone de soin
export const ZONE_SIDE_WEIGHT   = 1.2;   // +20 % par rapport à la zone de soin
export const ZONE_HEAL_WEIGHT   = 1;
export const ZONE_CENTER_CELL_SET = new Set(
  MAP_DATA.centers.map(([x, y]) => `${x},${y}`).filter(k => ZONE_CELL_SET.has(k)));

// Données statiques gelées : partagées (jamais copiées) par clone(), hachées une seule fois.
// Toute écriture accidentelle lèverait une erreur (modules ES = mode strict).
export function deepFreeze(o) {
  if (o === null || typeof o !== 'object' || Object.isFrozen(o)) return o;
  for (const k of Object.keys(o)) deepFreeze(o[k]);
  return Object.freeze(o);
}
ZONES.forEach(deepFreeze);

// Appartenance à une zone en O(1) : grille précalculée par zone (mêmes cases que zone.cells)
const ZONE_GRIDS = new Map(ZONES.map(z => {
  const grid = new Uint8Array(MAP_SIZE * MAP_SIZE);
  z.cells.forEach(c => { grid[c.y * MAP_SIZE + c.x] = 1; });
  return [z, grid];
}));
export function inZone(zone, pos) {
  const grid = ZONE_GRIDS.get(zone);
  if (!grid) return zone.cells.some(c => c.x === pos.x && c.y === pos.y);
  return pos.x >= 0 && pos.x < MAP_SIZE && pos.y >= 0 && pos.y < MAP_SIZE && grid[pos.y * MAP_SIZE + pos.x] === 1;
}

// Positions de départ — ordre des rôles : [Solo, Roam, Mage, DPT, Support] (engine/data/map.js)
export const SPAWN_POSITIONS = MAP_DATA.spawns.map(team => team.map(([x, y]) => ({ x, y })));

export const SPAWN_CELL_SET = [
  new Set(SPAWN_POSITIONS[0].map(c => `${c.x},${c.y}`)),
  new Set(SPAWN_POSITIONS[1].map(c => `${c.x},${c.y}`))
];

// Zones de soin (patch 1.4.0) : une zone par lane et par camp, dans le prolongement de la zone
// à gold de la lane, côté de son équipe. Elle ne soigne que son équipe (un ennemi peut y entrer mais
// n'est pas soigné) ; elle compte comme la zone à gold de sa lane pour le partage de l'or.
// Efficacité : 30 % des HP manquants au tour global 1 (20 % en 1.5.0, 30 % depuis le 2026-12-06), puis
// −1 point par tour global (29 % au tour 2…) jusqu'à 0 % (tour 31 et après). Sans recharge.
// Mana (2026-12-06) : 20 % du mana manquant par tour, constant (HEAL_MANA_PCT, ne diminue jamais).
export const HEAL_HEAL_PCT = 0.25;        // efficacité de départ (1.6.0 ; 30 % en 1.5.1)
export const HEAL_DECAY_PCT = 0.01;       // perte par tour global
export const HEAL_MIN_PCT = 0.15;         // plancher (1.6.0) : ne descend jamais sous 15 %
export const HEAL_MANA_PCT = 0.20;        // mana manquant rendu par tour (constant)

// Zaler R — Magnetic Zone : côté du carré (6×6 en 1.5.1)
export const ZALER_ZONE_SIZE = 6;

// Pénétration fixe des objets (« ignore X % ») — valeurs 1.6.0, cumulables
export const ARMOR_PEN_FLAT = Object.freeze({
  dague_destructrice: 4, revolver_d_or: 4.5, anneau_divin: 6, lame_du_ninja: 7,
  lame_tueuse_boucliers: 6, lame_de_nargoth: 6, bottes_assassin: 6,
});
// Dégâts d'une attaque de base : AA_AD_RATIO × AD (1.7.1 : 0,5, avant 0,25)
export const AA_AD_RATIO = 0.5;
export const MR_PEN_FLAT = Object.freeze({ sorcerer_boots: 6, furie_magique: 10 });
// Lame Bleue et les objets qui en découlent : passifs d'attaque renforcée 1 fois par tour (1.6.0)
// Passif UNIQUE « Lame Enchantée » (1.7.0) : un seul objet de la famille s'applique, par ordre de priorité
export const BLUE_BLADE_PRIORITY = ['holy_trinity', 'faux_bleue_du_mal', 'gantelet_refroidissant', 'blue_blade'];   // Marteau Divin supprimé (1.7.0)
export const BLUE_BLADE_FAMILY = new Set(BLUE_BLADE_PRIORITY);

// Nova (2026-12-07) — portails, mur, ultime (voir la section « Nova » de GameState)
export const NOVA_PORTAL_RANGE      = 5;    // +PM du portail bleu aux alliés : losange ≤ 5 cases
export const NOVA_RED_RANGE         = 3;    // portail rouge (dégâts/soin) : losange ≤ 3 cases (1.6.3, avant 5)
// Patch 1.7.0 : les objets donnent au plus +3 attaques de base par tour (4 au total) ; les sorts et
// passifs de héros peuvent dépasser ce plafond
// Héros à barre de Rage (pas de mana) : Sinys, Onys (1.7.0)
export const isRageHero = h => h.passive === 'sinys_passive' || h.passive === 'onys_passive';
// Champs touchés par _recalcDynamicStats (1.7.0)
const DYN_STAT_KEYS = ['ad', 'ap', 'armor', 'mr', '_poingAD', '_dieuGuerreAD', '_ninjaArmor', '_ninjaMR', '_taaravAP', '_oeilAP', '_torcheAP', '_manaAD', 'maxHP', 'currentHP', '_vieHP', '_sceptreAP'];
// Sorts qui immobilisent sans effet « root »/« stun » dans leurs données (Blason Glorieux, 1.7.0)
const ROOT_SPELL_IDS = new Set(['gabriel_w', 'fenino_r']);
export const MAX_ITEM_AA            = 3;
export const NOVA_BLUE_SLOW_RANGE   = 3;    // ralentissement du portail bleu : losange ≤ 3 cases (choix laissé à Claude)
export const NOVA_PORTAL_BASE       = 80;   // portail rouge : 80 + 0,6 AP (base ajoutée en 1.6.0 : Nova commence à 0 AP)
export const NOVA_PORTAL_AP_RATIO   = 0.6;  // dégâts magiques / soin du portail rouge
export const NOVA_PORTAL_PM         = 2;    // −2 PM aux ennemis / +2 PM aux alliés (portail bleu)
export const NOVA_PORTAL_SPAWN_DIST = 10;   // placement aléatoire au départ : ≤ 10 cases du spawn de Nova
export const NOVA_WALL_TURNS        = 3;    // durée du mur (tours de Nova)
export const NOVA_ULT_TURNS         = 3;    // durée de l'ultime (tours de Nova)
export const NOVA_ULT_MAGIC_AMP     = 0.30; // +30 % de dégâts magiques subis dans la zone de l'ultime
export function healZonePct(globalTurn) {
  return Math.max(HEAL_MIN_PCT, Math.round((HEAL_HEAL_PCT - HEAL_DECAY_PCT * (Math.max(1, globalTurn) - 1)) * 100) / 100);
}
// Une zone par lane et par camp (cases de engine/data/map.js ; x ≤ 14 → J1, x ≥ 15 → J2)
export const HEAL_ZONES = ['N', 'C', 'S'].flatMap(zoneId => [0, 1].map(playerIdx => deepFreeze({
  playerIdx, zoneId,
  cells: MAP_DATA.heal[zoneId].filter(([x]) => (x < MAP_SIZE / 2 ? 0 : 1) === playerIdx).map(([x, y]) => ({ x, y })),
}))).filter(h => h.cells.length);
export const HEAL_ZONE_CELL_SET = new Set(HEAL_ZONES.flatMap(h => h.cells.map(c => `${c.x},${c.y}`)));
export function healZoneAt(pos) {
  return pos ? HEAL_ZONES.find(h => h.cells.some(c => c.x === pos.x && c.y === pos.y)) || null : null;
}

// ============================================================
// DRAFT CONFIGURATION
// ============================================================

// Ban order: alternating, P1 first  (6 bans total)
export const BAN_ORDER = [0, 1, 0, 1, 0, 1]; // 3 bans par équipe (1 par rôle max, voir _isUnavailable)

// Pick order: 1-2-2-2-2-1  (10 picks total, 5 each)
export const PICK_SEQUENCE = [
  { p: 0, n: 1 },
  { p: 1, n: 2 },
  { p: 0, n: 2 },
  { p: 1, n: 2 },
  { p: 0, n: 2 },
  { p: 1, n: 1 }
];

// JSON.stringify perd SILENCIEUSEMENT tout Set rencontré (converti en "{}", jamais une erreur) — et
// plusieurs mécaniques de héros/zones s'appuient sur des Set comme état de partie (suivi Cupidon,
// Titan's Heart, Fenino, zones qui n'appliquent leurs dégâts qu'une fois par cible et par tour...).
// Utilisés par GameState.serialize()/applySerializedState() ci-dessous : plutôt que de traquer et
// convertir chaque champ Set à la main un par un (fragile, et déjà pris en défaut deux fois — un
// futur kit de héros ajoutant un nouveau Set retomberait dans le même piège sans qu'on y pense), ce
// replacer/reviver générique convertit N'IMPORTE QUEL Set trouvé n'importe où dans l'arbre, sans
// avoir besoin de connaître son nom de champ.
export function _setAwareReplacer(key, value) {
  return value instanceof Set ? { __set: true, values: [...value] } : value;
}
export function _setAwareReviver(key, value) {
  return (value && typeof value === 'object' && value.__set === true) ? new Set(value.values) : value;
}

// ============================================================
// GAME STATE
// ============================================================

export class GameState {
  /**
   * @param {object} [opts]
   * @param {number} [opts.seed]        graine du RNG (défaut : aléatoire)
   * @param {boolean} [opts.log=true]   tenir le journal texte (désactiver en simulation)
   */
  constructor(opts = {}) {
    // Crochets externes — jamais clonés ni sérialisés (voir engine/clone.js)
    this.ui    = null;        // adaptateur d'interface (refresh, openShop, updateTimer...) ou null
    this.stats = NULL_STATS;  // collecteur de statistiques (js/stats.js côté navigateur)
    this.logEnabled = opts.log !== false;
    this.rng = new Rng(opts.seed ?? ((Math.random() * 0x100000000) >>> 0));

    this.phase = 'draft';  // 'draft' | 'playing' | 'gameover'

    this.players = [
      { id: 1, heroes: [] },
      { id: 2, heroes: [] }
    ];

    // Draft state
    this.draft = {
      phase:          'ban',   // 'ban' | 'pick'
      banned:         new Set(),
      bannedRoles:    [[], []], // rôles déjà bannis par chaque joueur (1 par rôle max)
      picks:          [[], []],
      banIdx:         0,
      pickRound:      0,
      pickInRound:    0,
      runeSelections: {}       // { typeId: runeId }
    };

    // Per-turn damage tracking (used by rune Gardien)
    this._turnDmgReceived = {};

    // Brown spots — generated in startGame() after heroes are placed
    this.brownSpots = [];

    // Batteries de Pibot (une par héros Pibot, générée chaque tour)
    this.pibotBatteries = [];

    // Arbres de Sylvia (générés chaque tour de Sylvia)
    this.sylviaTrees = [];

    // Plantes de Penelope (1.7.0) : { x, y, ownerId (instanceId), playerIdx }
    this.penelopePlants = [];

    // Pièges posés sur la carte
    this.traps = [];

    // Loups de Noyala
    this.noyalaWolves = [];

    // Glyphes de Shallah
    this.glyphs = [];

    // Zones de bombardement (Stank - Appel)
    this.bombZones = [];

    // Murs de haine (Sharagoth - Mur de haine)
    this.hateWalls = [];

    // Zones de lame d'eau (Ondine)
    this.lameEauZones = [];

    // Zones d'amour fou (Cupidon - L'amour fou)
    this.amourFouZones = [];

    // Nova : garde contre l'enchaînement des portails (transitoire, toujours false entre deux actions)
    this._novaTeleporting = false;
    // Passif d'Aegis : source des dégâts quand ce n'est pas l'attaquant (loup) — transitoire
    this._dmgSourcePos = null;
    // Passif d'Aegis : coups mis de côté pendant un sort (null hors sort) — transitoire
    this._aegisDeferred = null;

    // Gold total gagné par équipe depuis le début
    this.teamGoldEarned = [0, 0];

    // Playing state
    this.globalTurn    = 1;
    this.heroTurnIndex = 0;
    this.log           = [];
    this.logIndex      = 0;   // monotonically increasing, never resets
    this.winnerIdx     = null;

    // Per-hero-turn state
    this.currentHero    = null;
    this.actionMode     = null;
    this.selectedSpell  = null;
    this.selectedWolf   = null;
    this.pushTarget     = null;
    this.actionsUsed       = 0;
    this.movementLeft      = 0;
    this.autoAttacksUsed   = 0;
    this.autoAttacksAllowed = 1;
    this.spellsUsed        = {};
    this._aaSource      = null;   // héros dont l'attaque de base est en cours (Bottes Renforcées, 1.7.0)
    this._splashScale   = null;   // héros dont l'éclaboussure d'Arc Multiple est en cours (1.7.0)
    this.canBuy         = true;
    this._buyUndo       = [];   // achats annulables du tour (undoBuy)

    // Timer
    this.timeLeft      = TURN_TIME;
    this._timerHandle  = null;
    this.timerPaused   = false;
  }

  // ============================================================
  // DRAFT
  // ============================================================

  draftCurrentPlayer() {
    const d = this.draft;
    if (d.phase === 'ban')  return BAN_ORDER[d.banIdx];
    if (d.phase === 'pick') return PICK_SEQUENCE[d.pickRound].p;
    return -1;
  }

  draftStatus() {
    // Returns a human-readable string for the UI
    const d   = this.draft;
    const p   = this.draftCurrentPlayer() + 1;
    if (d.phase === 'ban') {
      const myBansDone = [...Array(d.banIdx)].filter((_, i) => BAN_ORDER[i] === this.draftCurrentPlayer()).length;
      const bansPerPlayer = BAN_ORDER.length / 2;
      return `Joueur ${p} — Bannissement ${myBansDone + 1}/${bansPerPlayer}`;
    }
    if (d.phase === 'pick') {
      const seq  = PICK_SEQUENCE[d.pickRound];
      const done = this.players[seq.p].heroes.length; // picks done so far for that player
      return `Joueur ${p} — Sélection ${done + 1}/5`;
    }
    return '';
  }

  _isUnavailable(typeId) {
    const d = this.draft;
    if (d.banned.has(typeId)) return true;
    if (d.picks[0].includes(typeId) || d.picks[1].includes(typeId)) return true;
    // Pendant le ban : un joueur ne peut pas bannir 2 héros du même rôle
    if (d.phase === 'ban') {
      const banner = BAN_ORDER[d.banIdx];
      if (banner !== undefined && d.bannedRoles[banner].includes(HERO_TYPES[typeId].roleId)) return true;
    }
    // Pendant le pick : un joueur ne peut pas prendre 2 héros du même rôle
    if (d.phase === 'pick') {
      const seq = PICK_SEQUENCE[d.pickRound];
      if (seq) {
        const takenRoles = d.picks[seq.p].map(id => HERO_TYPES[id].roleId);
        if (takenRoles.includes(HERO_TYPES[typeId].roleId)) return true;
      }
    }
    return false;
  }

  banHero(typeId) {
    const d = this.draft;
    if (d.phase !== 'ban') return false;
    if (this._isUnavailable(typeId)) return false;

    d.banned.add(typeId);
    d.bannedRoles[BAN_ORDER[d.banIdx]].push(HERO_TYPES[typeId].roleId);
    this.stats.recordBan(typeId);
    d.banIdx++;
    this.addLog(`Joueur ${BAN_ORDER[d.banIdx - 1] + 1} bannit ${HERO_TYPES[typeId].name}`);

    if (d.banIdx >= BAN_ORDER.length) d.phase = 'pick';
    return true;
  }

  pickHero(typeId) {
    return this.pickHeroWithRune(typeId, null);
  }

  pickHeroWithRune(typeId, runeId) {
    const d = this.draft;
    if (d.phase !== 'pick') return false;
    if (this._isUnavailable(typeId)) return false;

    if (runeId) d.runeSelections[typeId] = runeId;

    const seq  = PICK_SEQUENCE[d.pickRound];
    d.picks[seq.p].push(typeId);
    this.stats.recordPick(typeId, seq.p);
    if (runeId) this.stats.recordRunePick(runeId, seq.p, typeId);
    const runeName = runeId && typeof RUNES !== 'undefined' && RUNES[runeId] ? ` [${RUNES[runeId].name}]` : '';
    this.addLog(`Joueur ${seq.p + 1} choisit ${HERO_TYPES[typeId].name}${runeName}`);

    d.pickInRound++;
    if (d.pickInRound >= seq.n) {
      d.pickRound++;
      d.pickInRound = 0;
    }

    if (d.pickRound >= PICK_SEQUENCE.length) {
      this.startGame(d.picks[0], d.picks[1]);
    }
    return true;
  }

  // ============================================================
  // GAME START
  // ============================================================

  startGame(p1Types, p2Types) {
    const sortByRole = types =>
      [...types].sort((a, b) => HERO_TYPES[a].roleOrder - HERO_TYPES[b].roleOrder);

    const s1 = sortByRole(p1Types);
    const s2 = sortByRole(p2Types);

    this.players[0].heroes = s1.map((t, i) => createHeroInstance(t, 0, i, this.draft.runeSelections[t] || null));
    this.players[1].heroes = s2.map((t, i) => createHeroInstance(t, 1, i, this.draft.runeSelections[t] || null));
    // Les définitions de sorts d'une instance ne changent jamais en cours de partie : gelées
    // pour être partagées entre clones (voir engine/clone.js).
    this.players.forEach(p => p.heroes.forEach(h => { h.spells.forEach(deepFreeze); Object.freeze(h.spells); }));

    // Place heroes at corner spawn positions and save spawn for solo_recall
    this.players[0].heroes.forEach((h, i) => { h.position = { ...SPAWN_POSITIONS[0][i] }; h.spawnPosition = { ...SPAWN_POSITIONS[0][i] }; });
    this.players[1].heroes.forEach((h, i) => { h.position = { ...SPAWN_POSITIONS[1][i] }; h.spawnPosition = { ...SPAWN_POSITIONS[1][i] }; });

    this._generateBrownSpots(8);
    // Nova : portails posés au hasard (tirés APRÈS les cases de butin : les parties sans Nova
    // gardent exactement les mêmes tirages qu'avant)
    this.players.forEach(p => p.heroes.forEach(h => { if (h.passive === 'nova_passive') this._novaPlacePortals(h); }));
    // Aegis : bouclier tourné vers le camp adverse au départ (J1 à gauche → droite, J2 → gauche)
    this.players.forEach(p => p.heroes.forEach(h => { if (h.passive === 'aegis_passive') h.aegisDir = { dx: h.playerIdx === 0 ? 1 : -1, dy: 0 }; }));
    this.phase = 'playing';
    this.heroTurnIndex = 0;
    this._startHeroTurn();
  }

  // ============================================================
  // TURN MANAGEMENT
  // ============================================================

  _currentPlayerIdx() { return this.heroTurnIndex % 2; }
  _currentHeroSlot()  { return Math.floor(this.heroTurnIndex / 2); }

  _startHeroTurn() {
    const pi   = this._currentPlayerIdx();
    const slot = this._currentHeroSlot();
    const hero = this.players[pi].heroes[slot];

    if (!hero || !hero.isAlive) { this._advance(); return; }

    // Invincibilité (Gabriel R) : immunité stun
    // Stun: skip this hero's turn entirely
    const stunIdx = (hero.invincibleTurnsLeft > 0) ? -1 : (hero.statusEffects || []).findIndex(e => e.type === 'stun');
    if (stunIdx !== -1) {
      hero.statusEffects[stunIdx].turns--;
      if (hero.statusEffects[stunIdx].turns <= 0) hero.statusEffects.splice(stunIdx, 1);
      this.addLog(`${hero.name} est étourdi — tour annulé !`);
      if (this.ui) this.ui.refresh();
      this._advance();
      return;
    }

    // Retirer le bonus temporaire de Tueur
    if (hero.tueurBonus || hero.tueurBonusAD || hero.tueurBonusAP) {
      const expAD = (hero.tueurBonusAD || 0) + (hero.tueurBonus || 0);
      const expAP = (hero.tueurBonusAP || 0) + (hero.tueurBonus || 0);
      hero.ad -= expAD;
      hero.ap -= expAP;
      this.addLog(`${hero.name} — bonus Tueur expiré (−${expAD} AD, −${expAP} AP)`);
      hero.tueurBonus = 0;
      hero.tueurBonusAD = 0;
      hero.tueurBonusAP = 0;
    }

    // Retirer le bonus temporaire du passif Decigeno
    if (hero.decigenoDmgPct) {
      this.addLog(`${hero.name} — bonus Passif expiré (−${hero.decigenoDmgPct}% dégâts)`);
      hero.decigenoDmgPct = 0;
    }

    // Passif Protection Divine : décrémenter le cooldown
    if (hero.items.includes('protection_divine') && (hero.protectionDivineCooldown || 0) > 0) {
      hero.protectionDivineCooldown--;
    }

    // Passif Épées Croisées : décrémenter le cooldown
    if (hero.items.includes('epees_croisees') && (hero.epeesCroiseesCooldown || 0) > 0) {
      hero.epeesCroiseesCooldown--;
    }

    // Passif Alternateur de Puissance : décrémenter le cooldown
    if (hero.items.includes('alternateur_de_puissance') && (hero.alternateurCooldown || 0) > 0) {
      hero.alternateurCooldown--;
    }

    // Hornet passif: réinitialiser le tracking (bonus PM appliqué après movementLeft)
    if (hero.passive === 'hornet_passive') {
      hero.hornetDidNotUsePMThisTurn = true;
      // Nettoyer les marques expirées — appliquer le CD si la marque expire sans réactivation
      Object.keys(hero.hornetHarpoonedTargets).forEach(targetId => {
        if ((hero.hornetHarpoonedTargets[targetId] || 0) <= this.globalTurn) {
          delete hero.hornetHarpoonedTargets[targetId];
          const qSpell = hero.spells.find(s => s.id === 'hornet_q');
          if (qSpell && (hero.cooldowns['hornet_q'] || 0) === 0) {
            const _expiredCd = Math.max(qSpell.cdMin ?? 1, qSpell.cooldown - (hero.cdReduction || 0));
            hero.cooldowns['hornet_q'] = _expiredCd;
            this.addLog(`${hero.name} — Lance Soyeuse : marque expirée, recharge ${_expiredCd} tours`);
          }
        }
      });
    }

    // ── Réinitialisations par tour (runes) ──────────────────
    this._turnDmgReceived = {};
    // Rune Attaque Rapide : le bonus s'arrête après un tour complet sans toucher la cible, puis CD 3
    if (hero.runeId === 'attaque_rapide' && hero._r1BonusTarget && (hero._r1LastDmgTurn ?? -9) < this.globalTurn - 1) {
      this._endAttaqueRapide(hero, '1 tour sans la toucher');
    }
    // Masque de Larme : +1 cumul par tour en combat (max 5 = +10 %), remis à 0 après 2 tours sans combat
    if (hero.items.includes('masque_de_larme')) {
      const last = hero._lastCombatTurn ?? -9;
      if (last <= this.globalTurn - 2) hero.masqueStacks = 0;
      else hero.masqueStacks = Math.min(5, (hero.masqueStacks || 0) + 1);
      if (hero.masqueStacks > 0) this.addLog(`${hero.name} — Masque de Larme : +${hero.masqueStacks * 2}% dégâts`);
    }
    hero._r5SpellHits = {};
    hero._r7Active    = {};
    hero._r10DmgToTarget = {};
    hero._r12FirstAaDone = false;
    hero._r16Active   = false;
    hero._r2AaThisTurn = false;

    // Rune 4 — Le Conquérant : decay si pas de dégâts au tour précédent
    if (hero.runeId === 'le_conquerant' && (hero._r4Stacks || 0) > 0) {
      if (!hero.dealtDamageLastTurn) {
        hero._r4TurnsNoDmg = (hero._r4TurnsNoDmg || 0) + 1;
        if (hero._r4TurnsNoDmg >= 2) {
          const s = hero._r4Stacks;
          hero.ad -= s * 5;
          hero.ap -= s * 5;
          if (hero._r4LifestealActive) { hero.lifeSteal -= 15; hero._r4LifestealActive = false; }
          hero._r4Stacks    = 0;
          hero._r4TurnsNoDmg = 0;
          this.addLog(`${hero.name} — Le Conquérant : stacks perdus (2 tours sans dégâts)`);
        }
      } else {
        hero._r4TurnsNoDmg = 0;
      }
    }

    // Rune 13 — Retour de Bâton : décrémenter la durée du bonus
    if (hero.runeId === 'retour_de_baton' && hero._r13Active) {
      hero._r13TurnsLeft--;
      if (hero._r13TurnsLeft <= 0) {
        hero._r13Active = false;
        hero.armor   -= 20;
        hero.mr      -= 20;
        this.addLog(`${hero.name} — Retour de Bâton : bonus expiré`);
        // Explosion : 4% HP max dégâts magiques aux ennemis à ≤4 cases
        if (hero.position) {
          const _rbEnemies = this._getEnemies(hero.playerIdx).filter(e =>
            e.isAlive && e.position && this._manhattan(hero.position, e.position) <= 4
          );
          _rbEnemies.forEach(e => {
            const _rbRaw = Math.floor(hero.maxHP * 0.04);
            const _rbDmg = this._reduceDmg(_rbRaw, 'magical', e);
            if (_rbDmg > 0) {
              this._applyDamage(e, _rbDmg, hero, 'magical');
              this.addLog(`${hero.name} — Retour de Bâton : −${_rbDmg} dégâts magiques (${e.name})`);
            }
          });
          this._checkGameOver();
        }
      }
    }

    // Rune 14 — Gardien : décrémenter la réduction de dégâts des alliés protégés
    this._getAllies(hero.playerIdx).forEach(ally => {
      if ((ally._guardianReductionTurns || 0) > 0) {
        ally._guardianReductionTurns--;
        if (ally._guardianReductionTurns === 0) {
          this.addLog(`${ally.name} — protection Gardien expirée`);
        }
      }
    });

    // Onys — Folie de rage (1.7.0) : fin des bonus après 2 tours (avant le calcul des PM du tour)
    if ((hero.onysRTurns || 0) > 0) {
      hero.onysRTurns--;
      if (hero.onysRTurns === 0) this._onysREnd(hero);
    }

    this.currentHero        = hero;
    this.actionsUsed        = 0;
    this.movementLeft       = hero.pm;

    // Hornet passif Suture : ajouter les PM bonus à movementLeft seulement (pas permanent)
    if (hero.passive === 'hornet_passive' && hero.hornetPMBonusNextTurn > 0) {
      this.movementLeft += hero.hornetPMBonusNextTurn;
      this.addLog(`${hero.name} — Passif Suture : +${hero.hornetPMBonusNextTurn} PM ce tour`);
      hero.hornetPMBonusNextTurn = 0;
    }
    this.autoAttacksUsed    = 0;
    this.autoAttacksAllowed = this._aaAllowedAtTurnStart(hero);   // objets plafonnés à +3 (1.7.0)
    if (hero.passive === 'abyss_passive') this.autoAttacksAllowed = 1;
    // Diamant de Glace (1.7.0) : −1 attaque de base ce tour (minimum 1) à ≤ 7 cases d'un ennemi qui le porte
    if (hero.position && this._getEnemies(hero.playerIdx).some(h =>
        h.position && h.items.includes('diamant_de_glace') && this._manhattan(h.position, hero.position) <= 7)) {
      this.autoAttacksAllowed = Math.max(1, this.autoAttacksAllowed - 1);
      this.addLog(`${hero.name} — Diamant de Glace : −1 attaque de base ce tour`);
    }
    hero._navitCdThisTurn = 0;
    this.spellsUsed         = {};
    hero.hornetIsReactivation = {};
    hero._titanHeartThisTurn  = new Set();
    hero._plaqueGolemDodgedThisTurn    = false;
    hero._walkerPMUsedThisTurn         = false;
    hero.ceinturePropulseeThisTurn     = false;
    if (hero.passive !== 'velna_passive') hero.velnaLumiereActive = false;
    if ((hero._echoCooldown || 0) > 0) hero._echoCooldown--;
    this.canBuy             = true;
    this._buyUndo           = [];
    this.actionMode         = null;
    this.selectedSpell      = null;
    this.selectedWolf       = null;

    // Apply and tick status effects
    hero.maledictionTurns = 0;
    hero.mutedThisTurn = false;
    for (const e of (hero.statusEffects || [])) {
      if (e.type === 'slow') {
        // Passif Plaque du Golem : esquive 1 ralentissement par tour
        if (hero.items?.includes('plaque_du_golem') && !hero._plaqueGolemDodgedThisTurn) {
          hero._plaqueGolemDodgedThisTurn = true;
          this.addLog(`${hero.name} — Plaque du Golem : ralentissement esquivé !`);
          continue;
        }
        // Poing de Rage / Lame Hachoir (1.7.0) : chaque ralentissement subi est réduit de 1 PM
        // Bottes Anti-Sort (1.7.0) : −1 PM de plus, cumulable
        const _slowRed = ((hero.items?.includes('poing_de_rage') || hero.items?.includes('lame_hachoir')) ? 1 : 0)
          + (hero.items?.includes('anti_spell_boots') ? 1 : 0);
        const _slowPm = Math.max(0, e.pmReduction - _slowRed);
        this.movementLeft = Math.max(0, this.movementLeft - _slowPm);
        this.addLog(`${hero.name} est ralenti (-${_slowPm} PM ce tour)`);
      }
      if (e.type === 'hemorrhage') {
        hero.hemorrhageTurns = Math.max(hero.hemorrhageTurns, e.turns);
        this.addLog(`${hero.name} est en hémorragie (soins -50%)`);
      }
      if (e.type === 'malediction') {
        hero.maledictionTurns = Math.max(hero.maledictionTurns, e.turns);
        this.addLog(`${hero.name} est maudit (portée sorts -3)`);
      }
      if (e.type === 'mute') {
        hero.mutedThisTurn = true;
        this.addLog(`${hero.name} est muet — sorts bloqués ce tour`);
      }
      e.turns--;
    }
    // Décrémenter les stacks Sceptre de Glace pour les slows qui expirent
    const _sceptreExpired = (hero.statusEffects || []).filter(e => e.fromSceptre && e.turns < 0).length;
    if (_sceptreExpired > 0) hero.sceptreGlaceStacks = Math.max(0, (hero.sceptreGlaceStacks || 0) - _sceptreExpired);
    hero.statusEffects = (hero.statusEffects || []).filter(e => e.turns >= 0);

    // Reset bouclier Dague du Soldat
    hero.daggerShield = 0;

    // ── Patch 1.7.0 — objets, au début du tour du héros ──
    // Bouclier Anticritique : −1 PM si un ennemi qui le porte est à ≤ 3 cases
    if (hero.position && this._getEnemies(hero.playerIdx).some(h =>
        h.position && h.items.includes('bouclier_anticritique') && this._manhattan(h.position, hero.position) <= 3)) {
      this.movementLeft = Math.max(0, this.movementLeft - 1);
      this.addLog(`${hero.name} — Bouclier Anticritique : −1 PM ce tour`);
    }
    // Casque de l'Empereur Ninja : +1 cumul par tour en combat (max 5), remis à 0 après 2 tours
    // sans infliger ni recevoir de dégâts (même suivi que le Masque de Larme)
    if (hero.items.includes('casque_empereur_ninja')) {
      const last = hero._lastCombatTurn ?? -9;
      hero.ninjaStacks = last <= this.globalTurn - 2 ? 0 : Math.min(5, (hero.ninjaStacks || 0) + 1);
      if (hero.ninjaStacks > 0) this.addLog(`${hero.name} — Casque de l'Empereur Ninja : +${hero.ninjaStacks * 3}% Armure et RM`);
    }
    // Ceinture Runique : 2 tours sans dégâts magiques → bouclier magique rechargé à 15 % des HP max
    if (hero.items.includes('ceinture_runique') && this.globalTurn - (hero._lastMagicHitTurn ?? -99) >= 2) {
      const cap = Math.floor(hero.maxHP * 0.15);
      if ((hero.runeShield || 0) < cap) {
        hero.runeShield = cap;
        this.addLog(`${hero.name} — Ceinture Runique : bouclier magique ${cap}`);
      }
    }
    // Combattant Anti-Mage (1.7.0) : bouclier magique et +15 % de vol de vie terminés après 2 tours
    if (hero.antimageUntil && this.globalTurn >= hero.antimageUntil) {
      hero.antimageUntil = 0;
      hero.antimageShield = 0;
      if (hero._antimageLS) { hero.lifeSteal -= 15; hero._antimageLS = false; }
      this.addLog(`${hero.name} — Combattant Anti-Mage : bouclier terminé`);
    }
    // Poing de Rage : le bouclier perd 1/3 de sa valeur de départ à chaque tour
    if ((hero.poingShield || 0) > 0) {
      hero.poingShield = Math.max(0, hero.poingShield - (hero.poingShieldStep || hero.poingShield));
      if (hero.poingShield === 0) this.addLog(`${hero.name} — Poing de Rage : bouclier dissipé`);
    }
    // Épée des Morts : 1/3 des dégâts différés tombe à chaque tour (dégâts bruts, sans attaquant)
    if (hero.morteDebt?.some(v => v > 0)) {
      const due = hero.morteDebt.shift();
      hero.morteDebt.push(0);
      if (due > 0) {
        this._morteTick = true;
        this._applyDamage(hero, due, null, 'raw');
        this._morteTick = false;
        this.addLog(`${hero.name} — Épée des Morts : −${due} HP (dégâts différés)`);
        // mort : comme la Glyphe Ultime (fin de partie éventuelle, sinon fin de son tour)
        if (!hero.isAlive) { this._checkGameOver(); return; }
      }
    }
    // Taarav — passif (1.7.0) : au début du tour d'un ennemi à ≤ 3 cases de la boule de vent,
    // 0,2 AD + 0,4 AP dégâts magiques
    if (hero.position) {
      for (const t of this._getEnemies(hero.playerIdx)) {
        if (t.passive !== 'taarav_passive' || !t.isAlive || !hero.position) continue;
        const ball = this._taaravBallPos(t);
        if (!ball || this._manhattan(ball, hero.position) > 3) continue;
        const raw = Math.floor(t.ad * 0.2 + this._effectiveAP(t) * 0.4);
        const dmg = this._reduceDmg(raw, 'magical', hero);
        if (dmg <= 0) continue;
        this._applyDamage(hero, dmg, t, 'magical');
        this.addLog(`${t.name} — Boule de vent : −${dmg} dégâts magiques (${hero.name})`);
        if (!hero.isAlive) { this._checkGameOver(); return; }
      }
    }
    this._recalcDynamicStats(hero);

    // Tick bouclier temporisé (Barrière Protectrice)
    if (hero.shieldTurnsLeft > 0) {
      hero.shieldTurnsLeft--;
      if (hero.shieldTurnsLeft === 0) {
        if (hero.shield > 0) {
          hero.shield = 0;
          this.addLog(`${hero.name} — Bouclier expiré`);
        }
        if (hero.passive === 'maahes_passive') hero.maahesSecheresseActive = false;
      }
    }

    // Épée Cinglante : expiration de la réduction d'armure
    if (hero.armorShredTurns > 0) {
      hero.armorShredTurns--;
      if (hero.armorShredTurns === 0 && hero.armorShred > 0) {
        hero.armor += hero.armorShred;
        hero.armorShred = 0;
        this.addLog(`${hero.name} — Armure restaurée (Épée Cinglante expirée)`);
      }
    }

    // Zaler — Magnetic Zone : décompte au début du tour de Zaler
    if (hero.zalerZone) {
      hero.zalerZone.turnsLeft--;
      if (hero.zalerZone.turnsLeft <= 0) { hero.zalerZone = null; this.addLog(`${hero.name} — Magnetic Zone expirée`); }
    }

    // Nova — mur et ultime : décompte au début du tour de Nova (3 → dure le tour du lancer et
    // les 2 suivants : chaque héros joue 3 tours sous l'effet)
    if (hero.passive === 'nova_passive') {
      hero.novaWalls.forEach(w => w.turnsLeft--);
      if (hero.novaWalls.some(w => w.turnsLeft <= 0)) this.addLog(`${hero.name} — Mur Astral expiré`);
      hero.novaWalls = hero.novaWalls.filter(w => w.turnsLeft > 0);
      if (hero.novaUlt) {
        hero.novaUlt.turnsLeft--;
        if (hero.novaUlt.turnsLeft <= 0) { hero.novaUlt = null; this.addLog(`${hero.name} — Éclipse terminée`); }
      }
    }

    // Glyphe Ultime (patch 1.3) : dure 2 tours de chaque ennemi — elle expire au début du
    // 2e tour suivant de Shallah
    if (hero.passive === 'shallah_passive') {
      const mine = this.glyphs.filter(g => g.type === 'ultimate' && g.ownerHero === hero);
      mine.forEach(g => { g.shallahTurnsLeft = (g.shallahTurnsLeft ?? 1) - 1; });
      if (mine.some(g => g.shallahTurnsLeft <= 0)) this.addLog(`${hero.name} — Glyphe Ultime expirée`);
      this.glyphs = this.glyphs.filter(g => !(g.type === 'ultimate' && g.ownerHero === hero && g.shallahTurnsLeft <= 0));
    }

    // Glyphe Ultime ennemie : l'ennemi enfermé subit des dégâts magiques au début de son tour
    {
      const _ug = this._trappingUltimateGlyph(hero);
      if (_ug && hero.isAlive) {
        const _ugRaw = Math.floor(_ug.baseDamage + this._effectiveAP(_ug.ownerHero) * _ug.apRatio);
        const _ugDmg = this._reduceDmg(_ugRaw, 'magical', hero);
        this._applySpellDamage(_ug.ownerHero, { damageType: 'magical' }, hero, _ugDmg);
        this.addLog(`${hero.name} — Glyphe Ultime de ${_ug.ownerHero.name} : −${_ugDmg} dégâts magiques`);
        // mort : fin de partie éventuelle, sinon fin de son tour (héros courant mort)
        if (!hero.isAlive) { this._checkGameOver(); return; }
      }
    }

    // Zone de bombardement (Stank - Appel) : dégâts en début de tour si dans la zone
    if (hero.position) {
      this.bombZones.forEach(bz => {
        if (!hero.isAlive) return;
        if (hero.playerIdx !== bz.caster.playerIdx && Math.abs(hero.position.x - bz.cx) + Math.abs(hero.position.y - bz.cy) <= bz.radius) {
          const raw = Math.floor(bz.baseDamage + bz.caster.ad * bz.adRatio);
          const dmg = this._reduceDmg(raw, 'physical', hero, bz.caster.armorPenPct || 0);
          this._applyDamage(hero, dmg, bz.caster, 'physical');
          this.addLog(`${hero.name} — Zone de bombardement : −${dmg} HP`);
        }
      });
      if (!hero.isAlive) { this._advance(); return; }
    }

    // Portails de Nova : effets au début du tour de chaque héros proche
    this._novaPortalTurnStart(hero);
    if (!hero.isAlive) { this._checkGameOver(); return; }

    // Zone d'amour fou (Cupidon - L'amour fou) : déplacement aléatoire des ennemis
    if (hero.position) {
      this.amourFouZones.forEach(zone => {
        if (!hero.isAlive || hero.playerIdx === zone.caster.playerIdx) return;
        if (Math.abs(hero.position.x - zone.cx) + Math.abs(hero.position.y - zone.cy) <= zone.size) {
          // Déplacement aléatoire dans une direction orthogonale
          const directions = [
            { dx: 1, dy: 0 },   // Est
            { dx: -1, dy: 0 },  // Ouest
            { dx: 0, dy: 1 },   // Sud
            { dx: 0, dy: -1 }   // Nord
          ];
          let moved = false;
          for (let attempt = 0; attempt < 4; attempt++) {
            const dir = directions[Math.floor(this.rng.next() * directions.length)];
            const nx = hero.position.x + dir.dx;
            const ny = hero.position.y + dir.dy;
            if (!this._wallFor(nx, ny, hero) && !this.getHeroAt(nx, ny)) {
              hero.position = { x: nx, y: ny };
              this.addLog(`${hero.name} — L'amour fou : déplacé aléatoirement à (${nx}, ${ny})`);
              moved = true;
              break;
            }
          }
          if (!moved) {
            this.addLog(`${hero.name} — L'amour fou : aucune direction disponible`);
          }
        }
      });
      if (!hero.isAlive) { this._advance(); return; }
    }

    // Vaillance (Ondine) : réinitialisation du bouclier de débuff chaque tour de héros
    if (hero.passive === 'vaillance') hero.debuffDodgedThisTurn = false;


    // Buff PM Tour (Miaou Miaou ! de Shana)
    if (hero.bonusPMNextTurn > 0) {
      this.movementLeft += hero.bonusPMNextTurn;
      this.addLog(`${hero.name} — Buff : +${hero.bonusPMNextTurn} PM ce tour (Miaou Miaou !)`);
      hero.bonusPMNextTurn = 0;
    }

    // Passif Gabriel — Pas Léger : +1 PM si un Gabriel allié est à ≤7 cases
    if (hero.position) {
      const gabrielNearby = this._getAllies(hero.playerIdx).find(a =>
        a !== hero && a.isAlive && a.passive === 'gabriel_passive' && a.position &&
        this._manhattan(hero.position, a.position) <= 7
      );
      if (gabrielNearby) {
        this.movementLeft++;
        this.addLog(`${hero.name} — Passif Pas Léger (${gabrielNearby.name}) : +1 PM`);
      }
    }

    // Passif Couronne Princière : +1 PM si un allié portant la Couronne est à ≤6 cases
    if (hero.position) {
      const couronneNearby = this._getAllies(hero.playerIdx).find(a =>
        a !== hero && a.isAlive && a.position && a.items.includes('couronne_princiere') &&
        this._manhattan(hero.position, a.position) <= 6
      );
      if (couronneNearby) {
        this.movementLeft++;
        this.addLog(`${hero.name} — Couronne Princière (${couronneNearby.name}) : +1 PM`);
      }
    }

    // Chronos : mémoriser la position de début de tour pour Rollback
    if (hero.passive === 'chronos_passive' && hero.position) {
      hero.chronosStartPos = { ...hero.position };
    }

    // Passif Faëna : reset bonus PO du W
    if (hero.passive === 'faena_passive') hero.faenaBonusPOTurn = 0;

    // Sylvia — reset du bonus AA d'arbre
    if (hero.passive === 'sylvia_passive') hero.sylviaAABonusActive = false;

    // Salena — reset Découpage
    if (hero.passive === 'salena_passive') hero.decoupageActive = false;

    // Sinys — décroissance de rage : perd 10% de sa rage actuelle en début de tour
    if (hero.passive === 'sinys_passive' && hero.currentMana > 0) {
      const _rageLoss = Math.floor(hero.currentMana * 0.10);
      if (_rageLoss > 0) {
        hero.currentMana = Math.max(0, hero.currentMana - _rageLoss);
        this.addLog(`${hero.name} — Décroissance de rage : −${_rageLoss} rage`);
      }
    }
    // Onys (1.7.0) : −10 Rage si ni attaque donnée ni reçue depuis le début du tour précédent
    if (hero.passive === 'onys_passive' && hero.currentMana > 0
        && (hero._lastCombatTurn ?? -9) < this.globalTurn - 1) {
      const _oLoss = Math.min(10, hero.currentMana);
      hero.currentMana -= _oLoss;
      this.addLog(`${hero.name} — Décroissance de rage : −${_oLoss} rage`);
    }

    // Passif Noyala — Chasse : +1 PM si adjacent à un mur
    if (hero.passive === 'noyala_passive' && hero.position) {
      const _wallDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
      if (_wallDirs.some(d => isWall(hero.position.x + d.dx, hero.position.y + d.dy))) {
        this.movementLeft++;
        this.addLog(`${hero.name} — Chasse : +1 PM (adjacent à un mur)`);
      }
      // Refresh PM des loups
      this.noyalaWolves.filter(w => w.ownerInstanceId === hero.instanceId).forEach(w => {
        w.pmLeft = hero.pm;
      });
    }

    // Passif Grolith — Pierre qui roule : +70 bouclier permanent par tour
    if (hero.passive === 'grolith_passive') {
      hero.shield = (hero.shield || 0) + 70;
      this.addLog(`${hero.name} — Pierre qui roule : bouclier +70 (total ${hero.shield})`);
    }

    // (patch 1.3) Sécheresse Infernale de Maahes n'inflige plus de dégâts autour de lui
    // L'art de la guerre (Maahes) : réinitialisation des cibles touchées au début du tour
    if (hero.passive === 'maahes_passive') hero.maahesRTargetsHit = {};

    // Passif Pibot — Batterie : supprime l'ancienne et génère une nouvelle chaque tour
    if (hero.passive === 'pibot_passive' && hero.position) {
      // Supprimer l'ancienne batterie de ce Pibot
      const oldIdx = this.pibotBatteries.findIndex(b => b.heroInstanceId === hero.instanceId);
      if (oldIdx !== -1) this.pibotBatteries.splice(oldIdx, 1);

      const occSet = new Set([
        ...this.brownSpots.map(s => `${s.x},${s.y}`),
        ...this.pibotBatteries.map(b => `${b.x},${b.y}`),
      ]);
      this.players.forEach(p => p.heroes.forEach(h => { if (h.position) occSet.add(`${h.position.x},${h.position.y}`); }));
      const cands = [];
      for (let bx = 0; bx < MAP_SIZE; bx++) for (let by = 0; by < MAP_SIZE; by++) {
        if (!isWall(bx, by) && !occSet.has(`${bx},${by}`) && this._manhattan(hero.position, {x:bx,y:by}) <= 5)
          cands.push({x:bx, y:by});
      }
      if (cands.length) {
        const pick = cands[Math.floor(this.rng.next() * cands.length)];
        this.pibotBatteries.push({ x: pick.x, y: pick.y, heroInstanceId: hero.instanceId });
      }
    }

    // Passif Sylvia — plantation d'arbres au début du tour
    if (hero.passive === 'sylvia_passive' && hero.position) {
      const _SYLV_MAX = 20;
      // Supprimer les arbres à plus de 20 cases
      const _removed = this.sylviaTrees.filter(t => this._manhattan(hero.position, t) > _SYLV_MAX).length;
      this.sylviaTrees = this.sylviaTrees.filter(t => this._manhattan(hero.position, t) <= _SYLV_MAX);
      if (_removed > 0) this.addLog(`${hero.name} — Passif : ${_removed} arbre${_removed > 1 ? 's' : ''} trop loin, retiré${_removed > 1 ? 's' : ''}`);
      // Planter de nouveaux arbres dans le rayon
      const _sylvCount = hero.sylviaTreesPerTurn || 1;
      const _sylvOcc = new Set([
        ...this.brownSpots.map(s => `${s.x},${s.y}`),
        ...this.pibotBatteries.map(b => `${b.x},${b.y}`),
        ...this.sylviaTrees.map(t => `${t.x},${t.y}`),
      ]);
      this.players.forEach(p => p.heroes.forEach(h => { if (h.position) _sylvOcc.add(`${h.position.x},${h.position.y}`); }));
      const _sylvCands = [];
      for (let bx = 1; bx < MAP_SIZE - 1; bx++) for (let by = 1; by < MAP_SIZE - 1; by++) {
        if (!isWall(bx, by) && !_sylvOcc.has(`${bx},${by}`) && this._manhattan(hero.position, { x: bx, y: by }) <= _SYLV_MAX)
          _sylvCands.push({ x: bx, y: by });
      }
      let _planted = 0;
      for (let i = 0; i < _sylvCount && _sylvCands.length; i++) {
        const _idx = Math.floor(this.rng.next() * _sylvCands.length);
        this.sylviaTrees.push({ x: _sylvCands[_idx].x, y: _sylvCands[_idx].y });
        _sylvOcc.add(`${_sylvCands[_idx].x},${_sylvCands[_idx].y}`);
        _sylvCands.splice(_idx, 1);
        _planted++;
      }
      if (_planted > 0) this.addLog(`${hero.name} — Passif : ${_planted} arbre${_planted > 1 ? 's' : ''} planté${_planted > 1 ? 's' : ''}`);
    }

    // Passif Layia : reset bonus PO temporaire
    if (hero.passive === 'layia_passive') {
      hero.layiaBonusPOTurn = 0;
    }

    // Passif Cupidon : les attaques de ce tour deviennent protection pour le prochain
    if (hero.passive === 'cupidon_passive') {
      hero.cupidonAttackedLastTurn = new Set([...hero.cupidonAttackedThisTurn]);
      hero.cupidonAttackedThisTurn = new Set();
      hero.cupidonWBoostTurn = false;
    }


    // Focus Lointain : réinitialiser les marques au début de chaque tour héros
    if (hero.items.includes('focus_lointain')) {
      hero.focusLointainMarks = {};
    }

    // Passif Plastron du Diable Immortel : explosion différée 2 tours après avoir subi des dégâts
    if (hero.items.includes('plastron_du_diable_immortel')
        && (hero.plastronDiableTriggerTurn || 0) > 0
        && this.globalTurn >= hero.plastronDiableTriggerTurn
        && hero.position) {
      hero.plastronDiableTriggerTurn = 0;
      const _pdiEnemies = this._getEnemies(hero.playerIdx).filter(e =>
        e.isAlive && e.position && this._manhattan(hero.position, e.position) <= 5
      );
      if (_pdiEnemies.length > 0) {
        const _pdiRaw = Math.floor(hero.maxHP * 0.03);   // 1.7.0 : avant 7 %
        let _pdiTotalDmg = 0;
        _pdiEnemies.forEach(e => {
          const _pdiDmg = this._reduceDmg(_pdiRaw, 'magical', e);
          if (_pdiDmg > 0) {
            this._applyDamage(e, _pdiDmg, hero, 'magical');
            _pdiTotalDmg += _pdiDmg;
            this.addLog(`${hero.name} — Plastron du Diable : −${_pdiDmg} dégâts magiques à ${e.name}`);
          }
        });
        if (_pdiTotalDmg > 0) {
          const _pdiHeal = Math.floor(_pdiTotalDmg * 2.5);   // 1.7.0 : avant 150 %
          hero.currentHP = Math.min(hero.maxHP, hero.currentHP + _pdiHeal);
          this.addLog(`${hero.name} — Plastron du Diable : +${_pdiHeal} HP (250% des dégâts)`);
        }
      }
    }

    // Passif Épées Croisées — Jambes de Feu : +1 PM si CD = 0
    if (hero.items.includes('epees_croisees') && !(hero.epeesCroiseesCooldown > 0)) {
      this.movementLeft++;
      hero.epeesCroiseesCooldown = 3;
      this.addLog(`${hero.name} — Jambes de Feu : +1 PM`);
    }

    // Passif Bottes de Grande Vitesse : +1 PM si aucun dégât infligé au tour précédent
    if (hero.items.includes('speed_boots') && !hero.dealtDamageLastTurn) {
      this.movementLeft++;
      this.addLog(`${hero.name} — Passif Bottes : +1 PM`);
    }

    // Passif Lame du Ninja : +1 PM si aucun dégât infligé au tour précédent
    if (hero.items.includes('lame_du_ninja') && !hero.dealtDamageLastTurn) {
      this.movementLeft++;
      this.addLog(`${hero.name} — Lame du Ninja : +1 PM`);
    }
    hero.dealtDamageLastTurn = false;

    // Passif Bouclier Basique : récupère 8% des HP manquants si HP < 50% max
    if (hero.items.includes('basic_shield') && hero.currentHP < hero.maxHP * 0.50) {
      const gain = Math.max(1, Math.floor((hero.maxHP - hero.currentHP) * 0.08));
      hero.currentHP = Math.min(hero.maxHP, hero.currentHP + gain);
      this.addLog(`${hero.name} — Passif Bouclier Basique : +${gain} HP`);
    }

    // Passif Masello : +1 PM par allié à ≤ 7 cases (Manhattan)
    if (hero.passive === 'masello_passive' && hero.position) {
      const nearby = this._getAllies(hero.playerIdx)
        .filter(a => a !== hero && a.isAlive && a.position && this._manhattan(hero.position, a.position) <= 7);
      if (nearby.length > 0) {
        this.movementLeft += nearby.length;
        this.addLog(`${hero.name} — Passif : +${nearby.length} PM (${nearby.length} allié${nearby.length > 1 ? 's' : ''} à portée)`);
      }
    }

    // Passif Sharagoth : bouclier de 7% HP max par allié à ≤ 10 cases (Manhattan)
    if (hero.passive === 'sharagoth_passive' && hero.position) {
      const nearby = this._getAllies(hero.playerIdx)
        .filter(a => a !== hero && a.isAlive && a.position && this._manhattan(hero.position, a.position) <= 10);
      if (nearby.length > 0) {
        const shieldAmt = nearby.length * Math.floor(hero.maxHP * 0.07);
        hero.shield = shieldAmt;
        hero.shieldTurnsLeft = 2;
        this.addLog(`${hero.name} — Passif : Bouclier +${shieldAmt} HP (${nearby.length} allié${nearby.length > 1 ? 's' : ''} à portée)`);
      }
    }

    // Passif Bâton d'Ancienneté : Développement ancien (+3AP, +10HP max, +30 Mana max / tour, max 10)
    if (hero.items.includes('baton_anciennete')) {
      const _stacks = hero.batonAncienStacks || 0;
      if (_stacks < 10) {
        hero.batonAncienStacks = _stacks + 1;
        hero.ap      += 3;
        hero.maxHP   += 10;  hero.currentHP = Math.min(hero.currentHP + 10, hero.maxHP);
        hero.maxMana += 30;
        this.addLog(`${hero.name} — Développement ancien : +3 AP, +10 HP max, +30 Mana max (${hero.batonAncienStacks}/10)`);
      }
    }

    // Passif Cœur du Monde : +15 AP et +2% efficacité soins/boucliers par tranche de 100% regen mana bonus (1.7.0 : avant 10 / 4 %)
    if (hero.items.includes('coeur_du_monde')) {
      // Retirer l'ancien bonus
      const _oldCMStacks = hero._coeurMondeStacks || 0;
      if (_oldCMStacks > 0) {
        hero.ap           -= _oldCMStacks * 15;
        hero.healEfficiency = Math.max(0, (hero.healEfficiency || 0) - _oldCMStacks * 2);
      }
      // Calculer le nouveau bonus (manaRegenPct inclut les stats de l'item lui-même)
      const _newCMStacks = Math.floor((hero.manaRegenPct || 0) / 100);
      hero._coeurMondeStacks = _newCMStacks;
      if (_newCMStacks > 0) {
        hero.ap            += _newCMStacks * 15;
        hero.healEfficiency = (hero.healEfficiency || 0) + _newCMStacks * 2;
        this.addLog(`${hero.name} — Cœur du Monde : +${_newCMStacks * 15} AP, +${_newCMStacks * 2}% soins (${_newCMStacks} tranche${_newCMStacks > 1 ? 's' : ''})`);
      }
    }

    this._shieldCutCheck();
    this._resetTimer();
    this.addLog(`── Tour de ${hero.name} (Joueur ${pi + 1}) — 💰 ${hero.gold}g`);

    if (this.ui) { this.ui.refresh(); this.ui.openShop(); }
  }

  endHeroTurn() {
    this._stopTimer();
    this.actionMode    = null;
    this.selectedSpell = null;
    this.selectedWolf  = null;

    const hero = this.currentHero;

    // Sorts multi-activation : appliquer le CD si utilisé au moins 1 fois mais pas épuisé
    if (hero) {
      hero.spells.forEach(spell => {
        const _maxUses = this.spellMaxUses(hero, spell);
        if (_maxUses <= 1) return;
        const _usedCount = typeof this.spellsUsed[spell.id] === 'number' ? this.spellsUsed[spell.id] : 0;
        if (_usedCount > 0 && _usedCount < _maxUses && (hero.cooldowns[spell.id] || 0) === 0) {
          const _minCd = spell.cdMin ?? 1;
          hero.cooldowns[spell.id] = Math.max(_minCd, spell.cooldown - (hero.cdReduction || 0));
        }
      });
    }

    // Mémorise la zone sur laquelle le héros termine son tour individuel (pour les golds de zone en fin de tour global)
    if (hero && hero.position) {
      const _hz = healZoneAt(hero.position);
      hero.zoneAtEndOfTurn = ZONES.find(z => inZone(z, hero.position))
        || (_hz ? ZONES.find(z => z.id === _hz.zoneId) : null) || null;
      const _pk = `${hero.position.x},${hero.position.y}`;
      hero.zoneWeightAtEndOfTurn = ZONE_CENTER_CELL_SET.has(_pk) ? ZONE_CENTER_WEIGHT
        : ZONE_CELL_SET.has(_pk) ? ZONE_SIDE_WEIGHT : ZONE_HEAL_WEIGHT;
    } else if (hero) {
      hero.zoneAtEndOfTurn = null;
    }
    // Nova R (Éclipse) : depuis 1.6.3, la zone à gold n'est plus désactivée (seulement le soin, plus bas)

    // Zone de soin (1.4.0, efficacité décroissante 1.5.0) — si le héros finit son tour dans une zone de soin de SON équipe :
    // 30 % des HP manquants au tour global 1, −1 point par tour global, jusqu'à 0 % (healZonePct).
    // Désactivée par l'Éclipse de Nova (soin, mana et Anneau Magique).
    let _healZone = hero && hero.isAlive ? healZoneAt(hero.position) : null;
    if (_healZone && this._novaLaneDisabled(_healZone.zoneId)) _healZone = null;
    const _healPct = healZonePct(this.globalTurn);
    if (_healZone && _healZone.playerIdx === hero.playerIdx && _healPct > 0) {
      const missing = hero.maxHP - hero.currentHP;
      if (missing > 0) {
        const healFactor = hero.hemorrhageTurns > 0 ? 0.5 : 1;
        const heal = Math.floor(missing * _healPct * healFactor);
        hero.currentHP = Math.min(hero.maxHP, hero.currentHP + heal);
        this.addLog(`${hero.name} — Zone de soin : +${heal} HP${hero.hemorrhageTurns > 0 ? ' (hémorragie -50%)' : ''}`);
      }
    }

    // Fenino Sort 3 — appliquer root + réduction dégâts aux ennemis tagués
    if (hero && hero.feninoRActive && hero.feninoRTagged?.size > 0) {
      hero.feninoRTagged.forEach(instanceId => {
        const tagged = this.players.flatMap(p => p.heroes).find(h => h.instanceId === instanceId);
        if (!tagged || !tagged.isAlive) return;
        tagged.rootTurns = Math.max(tagged.rootTurns || 0, 1);
        tagged.feninoDebuffActive = true;
        this.addLog(`${tagged.name} — Figez vous ! : root + dégâts −30% au prochain tour`);
      });
      this._voodooAutoStatue();
    }
    if (hero) { hero.feninoRActive = false; hero.feninoRTagged = null; }

    // Sinys — Rage ultime : explosion en fin de tour
    if (hero && hero.isAlive && hero.sinysRActive && hero.sinysRDmgData) {
      const _sd = hero.sinysRDmgData;
      const _sRawBase = Math.floor(_sd.base + hero.ad * _sd.adRatio + _sd.rage);
      this._getEnemies(hero.playerIdx).filter(e =>
        e.isAlive && e.position && this._manhattan(hero.position, e.position) <= 5
      ).forEach(e => {
        const _sDmg = this._reduceDmg(_sRawBase, 'physical', e);
        this._applyDamage(e, _sDmg, hero, 'physical');
        this.addLog(`${hero.name} — Rage ultime : −${_sDmg} dégâts physiques (${e.name})`);
      });
      hero.sinysRActive  = false;
      hero.sinysRDmgData = null;
      this._checkGameOver();
    }

    // Nettoyer le debuff Fenino en fin de tour du héros affecté
    if (hero && hero.feninoDebuffActive) hero.feninoDebuffActive = false;

    // Passif Anneau Magique (1.4.0) : 10 % du mana manquant en finissant son tour dans une zone de soin de son équipe
    if (hero && hero.isAlive && hero.items.includes('magic_ring') && _healZone && _healZone.playerIdx === hero.playerIdx) {
      const gain = Math.floor((hero.maxMana - hero.currentMana) * 0.10);
      if (gain > 0) {
        hero.currentMana = Math.min(hero.maxMana, hero.currentMana + gain);
        this.addLog(`${hero.name} — Anneau Magique : +${gain} mana (zone de soin)`);
      }
    }

    // Zone de soin — mana (2026-12-06) : 20 % du mana manquant à chaque fin de tour dans une zone
    // de soin de son équipe, sans diminution avec les tours (après l'Anneau Magique, qui garde
    // sa valeur). Pas pour Sinys : sa barre de mana est sa Rage.
    if (hero && hero.isAlive && _healZone && _healZone.playerIdx === hero.playerIdx && !isRageHero(hero)) {
      const gain = Math.floor((hero.maxMana - hero.currentMana) * HEAL_MANA_PCT);
      if (gain > 0) {
        hero.currentMana = Math.min(hero.maxMana, hero.currentMana + gain);
        this.addLog(`${hero.name} — Zone de soin : +${gain} mana`);
      }
    }

    // Passif Faux Noire (1.4.0) : +25g en finissant son tour au centre d'une zone à golds
    if (hero && hero.isAlive && hero.items.includes('black_scythe') && hero.position
        && ZONE_CENTER_CELL_SET.has(`${hero.position.x},${hero.position.y}`)) {
      this._giveGold(hero, 25);
      this.addLog(`${hero.name} — Faux Noire : +25g (centre de zone)`);
    }


    // Lame d'eau : fin du tour d'Ondine → dégâts + déplacement
    if (hero && hero.passive === 'vaillance' && this.lameEauZones.length) {
      this.lameEauZones.forEach(zone => {
        if (zone.caster !== hero) return;
        this._applyLameEauDamage(zone);
        zone.cx += zone.dx;
        zone.cy += zone.dy;
        zone.turnsLeft--;
      });
      this.lameEauZones = this.lameEauZones.filter(z => z.turnsLeft > 0);
    }

    // Purge des effets de statut expirés (turns=0 conservés pendant le tour pour l'affichage)
    if (hero) hero.statusEffects = (hero.statusEffects || []).filter(e => e.turns > 0);

    // Penelope — passif (1.7.0) : une plante pousse sur sa case à la fin de son tour
    if (hero && hero.isAlive && hero.position && hero.passive === 'penelope_passive'
        && !this.penelopePlants.some(p => p.x === hero.position.x && p.y === hero.position.y)) {
      this.penelopePlants.push({ x: hero.position.x, y: hero.position.y, ownerId: hero.instanceId, playerIdx: hero.playerIdx });
      this.addLog(`${hero.name} — Passif : une plante pousse`);
    }

    // Passif Grimoire Magique : +50 mana si au moins 1 PM restant
    if (hero && hero.items.includes('grimoire_magique') && this.movementLeft >= 1) {
      hero.currentMana = Math.min(hero.maxMana, hero.currentMana + 50);
      this.addLog(`${hero.name} — Passif Grimoire Magique : +50 mana`);
    }

    // Décrément hémorragie, root, invincibilité en fin de tour
    if (hero && hero.hemorrhageTurns > 0) hero.hemorrhageTurns--;
    if (hero && hero.rootTurns > 0) hero.rootTurns--;
    if (hero && hero.invincibleTurnsLeft > 0) hero.invincibleTurnsLeft--;

    // Noyala R — Loup et Moi : dégâts si adjacent à un ennemi en fin de tour
    if (hero && hero.noyalaRUsedThisTurn && hero.position) {
      hero.noyalaRUsedThisTurn = false;
      const rSpell = hero.spells.find(s => s.id === 'noyala_r');
      if (rSpell) {
        const _rDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        this._getEnemies(hero.playerIdx).forEach(e => {
          if (!e.isAlive || !e.position) return;
          if (_rDirs.some(d => e.position.x === hero.position.x + d.dx && e.position.y === hero.position.y + d.dy)) {
            const raw = Math.floor(rSpell.baseDamage + hero.ad * rSpell.adRatio);
            const dmg = this._reduceDmg(raw, rSpell.damageType, e);
            this._applyDamage(e, dmg, hero, rSpell.damageType);
            this.addLog(`${hero.name} — Loup et Moi : ${e.name} subit −${dmg} dégâts !`);
          }
        });
        this._checkGameOver();
      }
    }

    // Flamme Intense / Flamme du Soleil Flamboyant : dégâts adjacents en fin de tour
    if (hero && hero.position) {
      const flammeItem = hero.items.includes('flamme_du_soleil_flamboyant') ? 'flamme_du_soleil_flamboyant'
                       : hero.items.includes('flamme_intense') ? 'flamme_intense' : null;
      if (flammeItem) {
        // Flamme du Soleil Flamboyant (1.7.0) : 20 + 2 % des HP max à ≤ 3 cases (avant 5 %, adjacent)
        const soleil = flammeItem === 'flamme_du_soleil_flamboyant';
        this._getEnemies(hero.playerIdx).forEach(e => {
          if (!e.isAlive || !e.position) return;
          if (soleil ? this._manhattan(hero.position, e.position) <= 3 : this._chebyshev(hero.position, e.position) <= 1) {
            const raw = soleil ? Math.floor(20 + hero.maxHP * 0.02) : Math.floor(hero.maxHP * 0.01);
            const dmg = this._reduceDmg(raw, 'magical', e);
            if (dmg > 0) {
              this._applyDamage(e, dmg, hero, 'magical');
              this.addLog(`${hero.name} — Flamme : ${e.name} subit −${dmg} dégâts magiques`);
            }
          }
        });
        this._checkGameOver();
      }
    }

    // Hornet — Passif Suture : si aucun PM utilisé ce tour
    if (hero && hero.passive === 'hornet_passive' && hero.hornetDidNotUsePMThisTurn && hero.isAlive) {
      let healed = false;
      // Retirer l'hémorragie
      if (hero.hemorrhageTurns > 0) {
        hero.hemorrhageTurns = 0;
        this.addLog(`${hero.name} — Passif Suture : hémorragie retirée`);
        healed = true;
      }
      // Se soigner
      const healAmount = Math.floor(80 + hero.ad * 1);
      hero.currentHP = Math.min(hero.maxHP, hero.currentHP + healAmount);
      this.addLog(`${hero.name} — Passif Suture : +${healAmount} HP (${hero.currentHP}/${hero.maxHP})`);
      // Bonus PM au prochain tour
      hero.hornetPMBonusNextTurn = 3;
      this.addLog(`${hero.name} — Passif Suture : +3 PM au prochain tour`);
    }

    // Rune 2 — Vitesse Létale : tracking des tours consécutifs avec AA
    if (hero && hero.runeId === 'vitesse_letale') {
      if (hero._r2AaThisTurn) {
        hero._r2ConsecTurns = (hero._r2ConsecTurns || 0) + 1;
        if (hero._r2ConsecTurns >= 3 && !hero._r2Active) {
          hero._r2Active = true;
          hero.extraAutoAttacks = (hero.extraAutoAttacks || 0) + 1;
          hero.po += 1;
          this.addLog(`${hero.name} — Vitesse Létale : +1 attaque/tour et +1 PO activés !`);
        }
      } else {
        hero._r2ConsecTurns = 0;
        if (hero._r2Active) {
          hero._r2Active = false;
          hero.extraAutoAttacks = Math.max(0, (hero.extraAutoAttacks || 0) - 1);
          hero.po -= 1;
          this.addLog(`${hero.name} — Vitesse Létale : bonus perdu (tour sans AA)`);
        }
      }
    }

    // Rune 9 — Comète : vérifier si une comète cible ce héros à sa position finale
    if (hero && hero.isAlive && hero.position) {
      this._getEnemies(hero.playerIdx).forEach(enemy => {
        if (!enemy._r9Pending || enemy._r9Pending.targetId !== hero.instanceId) return;
        const pending = enemy._r9Pending;
        enemy._r9Pending = null;
        if (hero.position.x === pending.x && hero.position.y === pending.y) {
          const _cometRaw = Math.floor(80 + this._effectiveAP(enemy) * 0.9);
          const _cometDmg = this._reduceDmg(_cometRaw, 'magical', hero);
          if (_cometDmg > 0) {
            this._applyDamage(hero, _cometDmg, enemy, 'magical');
            this.addLog(`${enemy.name} — Comète : −${_cometDmg} dégâts magiques sur ${hero.name}`);
          }
        }
      });
      this._checkGameOver();
    }

    this.currentHero  = null;
    this._advance();
  }

  _advance() {
    this._shieldCutCheck();
    this.heroTurnIndex++;
    if (this.heroTurnIndex >= 10) { this._endGlobalTurn(); return; }
    const pi   = this._currentPlayerIdx();
    const slot = this._currentHeroSlot();
    const hero = this.players[pi].heroes[slot];
    if (!hero || !hero.isAlive) { this._advance(); return; }
    this._startHeroTurn();
  }

  _endGlobalTurn() {
    this.globalTurn++;
    if (this.globalTurn > MAX_TURNS) { this.endGame(null); return; }

    // Passive gold + regen + cooldowns per hero
    this.players.forEach(player => {
      player.heroes.forEach(hero => {
        if (!hero.isAlive) return;
        this._giveGold(hero, PASSIVE_GOLD);
        if (hero.goldPerTurn > 0) this._giveGold(hero, hero.goldPerTurn);
        if (hero.items.includes('faucille_noire') && hero.position && !ZONE_CELL_SET.has(`${hero.position.x},${hero.position.y}`)) {
          this._giveGold(hero, 25);
          this.addLog(`${hero.name} — Faucille Noire : +25g (hors zone)`);
        }
        // Anneau du Mage Mineur (1.4.0) : perte d'un cumul (−5 AP) tous les 3 tours
        if ((hero.mageRingStacks || 0) > 0) {
          hero.mageRingDecay = (hero.mageRingDecay || 0) + 1;
          if (hero.mageRingDecay >= 3) {
            hero.mageRingDecay = 0;
            hero.mageRingStacks--;
            hero.ap -= 5;
            this.addLog(`${hero.name} — Anneau du Mage Mineur : −5 AP (${hero.mageRingStacks}/10)`);
          }
        } else hero.mageRingDecay = 0;
        const _healEffMult = 1 + (hero.healEfficiency || 0) / 100;
        const _hpRegenMult = _healEffMult * (1 + (hero.hpRegenPct || 0) / 100);
        hero.currentHP   = Math.min(hero.maxHP,   hero.currentHP   + Math.floor(hero.hpRegen * (hero.hemorrhageTurns > 0 ? 0.5 : 1) * _hpRegenMult));
        // Passif Armure de la Vie : +10% HP manquants si aucun dégât reçu ce tour
        if (hero.items.includes('armure_de_la_vie') && !hero.tookDmgThisGlobalTurn) {
          const regen = Math.floor((hero.maxHP - hero.currentHP) * 0.10);
          if (regen > 0) {
            hero.currentHP = Math.min(hero.maxHP, hero.currentHP + regen);
            this.addLog(`${hero.name} — Armure de la Vie : +${regen} HP (pas de dégâts)`);
          }
        }
        // Passif Voile Antimagie : diminuer le cooldown
        if (hero.items.includes('voile_antimagie') && hero.voileCooldown > 0) {
          hero.voileCooldown--;
        }
        hero.tookDmgThisGlobalTurn = false;
        // Tick DOTs (Nuisance noire, etc.)
        if (hero.dots && hero.dots.length) {
          // Rune 11 — Toucher Sombre : étendre la durée au plus long DOT de la cible
          const _maxOtherDot = Math.max(0, ...hero.dots.filter(d => d.label !== 'Toucher Sombre').map(d => d.turns));
          hero.dots.forEach(dot => {
            if (dot.label === 'Toucher Sombre' && _maxOtherDot > dot.turns) dot.turns = _maxOtherDot;
          });
          hero.dots.forEach(dot => {
            if (!hero.isAlive) return;
            const dotType = dot.type || 'magical';
            const dmg = dotType === 'raw' ? dot.dmgPerTurn : this._reduceDmg(dot.dmgPerTurn, dotType, hero);
            this._applyDamage(hero, dmg, dot.caster, dotType);
            const typeLabel = dotType === 'raw' ? 'bruts' : 'magiques';
            this.addLog(`${hero.name} — ${dot.label || 'Nuisance noire'} : −${dmg} dégâts ${typeLabel}`);
            dot.turns--;
          });
          hero.dots = hero.dots.filter(d => d.turns > 0);
        }
        const _manaRegenMult = _healEffMult * (1 + (hero.manaRegenPct || 0) / 100);
        if (!isRageHero(hero))
          hero.currentMana = Math.min(hero.maxMana, hero.currentMana + Math.floor(hero.manaRegen * _manaRegenMult));
        hero.spells.forEach(sp => { if (hero.cooldowns[sp.id] > 0) hero.cooldowns[sp.id]--; });
        // Rune CD — non réductible par cdReduction
        if ((hero.runeCd || 0) > 0) hero.runeCd--;
      });
    });

    // Zone gold — basé sur la position à la fin du tour individuel de chaque héros (zone à gold ou
    // zone de soin de la lane). Patch 1.4.0 : les Supports ne comptent pas et ne gagnent rien ;
    // partage pondéré (centre de la zone 1,25, ailleurs 1) ; toutes les zones valent ZONE_GOLD.
    ZONES.forEach(zone => {
      const present = [];
      this.players.forEach((player, pi) => {
        player.heroes.forEach(hero => {
          if (hero.isAlive && hero.roleId !== 'support' && hero.zoneAtEndOfTurn && hero.zoneAtEndOfTurn.id === zone.id)
            present.push({ hero, pi, w: hero.zoneWeightAtEndOfTurn || 1 });
        });
      });
      if (!present.length) return;
      const totalW = present.reduce((s, p) => s + p.w, 0);
      present.forEach(({ hero, pi, w }) => {
        const share = Math.floor(ZONE_GOLD * w / totalW);
        const gold = hero.roleId === 'roam' ? Math.floor(share / 3) : share;
        this._giveGold(hero, gold);
        this.addLog(`${hero.name} (J${pi + 1}) +${gold}g (Zone ${zone.name})`);
      });
    });
    this.players.forEach(p => p.heroes.forEach(h => {
      h.zoneAtEndOfTurn = null;
      h.zoneWeightAtEndOfTurn = 1;
    }));

    // Pièges — décompte
    this.traps.forEach(t => { if (!t.permanent) t.turnsLeft--; });
    this.traps = this.traps.filter(t => t.turnsLeft > 0);

    // Glyphes — décompte (turnsLeft === -1 = ultime, expire au tour de Shallah seulement)
    this.glyphs.forEach(g => { if (g.turnsLeft > 0) g.turnsLeft--; });
    this.glyphs = this.glyphs.filter(g => g.turnsLeft !== 0);

    // Zones de bombardement — décompte
    this.bombZones.forEach(bz => bz.turnsLeft--);
    this.bombZones = this.bombZones.filter(bz => {
      if (bz.turnsLeft <= 0) { this.addLog('💥 Zone de bombardement expirée'); return false; }
      return true;
    });

    // Passif de Nova : tous les 2 tours globaux (début des tours 3, 5, 7…), les portails rouge et
    // bleu échangent leurs couleurs (= leurs positions)
    if (this.globalTurn % 2 === 1) {
      for (const n of this._novaHeroes()) {
        if (!n.novaPortals) continue;
        const { red, blue } = n.novaPortals;
        n.novaPortals = { red: blue, blue: red };
        this.addLog(`${n.name} — les portails échangent leurs couleurs`);
      }
    }

    // Murs de haine — décompte
    this.hateWalls.forEach(w => w.turnsLeft--);
    this.hateWalls = this.hateWalls.filter(w => {
      if (w.turnsLeft <= 0) { this.addLog('Mur de haine expiré'); return false; }
      return true;
    });

    // Lame d'eau — réinitialisation des dégâts du tour
    this.lameEauZones.forEach(z => z.damagedThisTurn = new Set());
    this.lameEauZones = this.lameEauZones.filter(z => z.turnsLeft > 0);

    // Zones d'amour fou — décompte
    this.amourFouZones.forEach(z => z.turnsLeft--);
    this.amourFouZones = this.amourFouZones.filter(z => {
      if (z.turnsLeft <= 0) { this.addLog('💕 Zone d\'amour fou expirée'); return false; }
      return true;
    });

    // Bouclier Protecteur Divin : mise à jour des boucliers alliés
    this._recalcBPDShield();

    this.addLog(`═══ Fin tour ${this.globalTurn - 1} ═══`);
    this.heroTurnIndex = 0;
    this._startHeroTurn();
  }

  // ============================================================
  // TIMER
  // ============================================================

  _resetTimer() {
    this._stopTimer();
    this.timeLeft = TURN_TIME;
    this.timerPaused = false;
    if (this.ui) this._timerHandle = setInterval(() => this._tickTimer(), 1000);
  }

  _tickTimer() {
    this.timeLeft--;
    if (this.ui) this.ui.updateTimer(this.timeLeft, false);
    if (this.timeLeft <= 0) {
      this.addLog('⏱ Temps écoulé — fin de tour automatique');
      if (this.ui && this.ui.onTimeout) this.ui.onTimeout(); else this.endHeroTurn();
    }
  }

  _stopTimer() {
    if (this._timerHandle) { clearInterval(this._timerHandle); this._timerHandle = null; }
  }

  pauseTimer() {
    if (this.timerPaused || !this._timerHandle) return;
    this._stopTimer();
    this.timerPaused = true;
    if (this.ui) this.ui.updateTimer(this.timeLeft, true);
  }

  resumeTimer() {
    if (!this.timerPaused) return;
    this.timerPaused = false;
    if (this.ui) this._timerHandle = setInterval(() => this._tickTimer(), 1000);
    if (this.ui) this.ui.updateTimer(this.timeLeft, false);
  }

  // ============================================================
  // SHOP  (hero pays from their own gold)
  // ============================================================

  // Returns true if hero owns all items in recipe (handles duplicates)
  _hasComponents(hero, recipe) {
    const owned = [...hero.items];
    for (const cId of recipe) {
      const idx = owned.indexOf(cId);
      if (idx === -1) return false;
      owned.splice(idx, 1);
    }
    return true;
  }

  // Coût récursif : crédite les sous-composants possédés même pour les intermédiaires manquants
  _missingCostRecursive(ownedCopy, recipe) {
    let cost = 0;
    for (const cId of recipe) {
      const idx = ownedCopy.indexOf(cId);
      if (idx !== -1) {
        ownedCopy.splice(idx, 1);
      } else {
        const comp = EQUIPMENT[cId];
        cost += comp.combineCost + this._missingCostRecursive(ownedCopy, comp.recipe);
      }
    }
    return cost;
  }

  getBuyCost(hero, itemId) {
    const item = EQUIPMENT[itemId];
    if (!item.recipe.length) return item.combineCost;
    return item.combineCost + this._missingCostRecursive([...hero.items], item.recipe);
  }

  // Consomme les composants récursivement (sous-composants si l'intermédiaire est absent)
  _consumeComponents(hero, recipe) {
    const _isSinys = isRageHero(hero);
    const _MANA_STATS = new Set(['maxMana', 'manaRegen', 'manaRegenPct', 'manaOnSpell', 'manaOnAutoAttack', 'manaOnSpellMax']);
    for (const cId of recipe) {
      const idx = hero.items.indexOf(cId);
      if (idx !== -1) {
        hero.items.splice(idx, 1);
        Object.entries(EQUIPMENT[cId].stats).forEach(([stat, val]) => {
          if (_isSinys && _MANA_STATS.has(stat)) return;
          hero[stat] -= val;
          if (stat === 'pm') this.movementLeft = Math.max(0, this.movementLeft - val);
          if (stat === 'extraAutoAttacks') this.autoAttacksAllowed = Math.max(1, this.autoAttacksAllowed - val);
        });
        hero.currentHP   = Math.min(hero.maxHP,   hero.currentHP);
        if (!_isSinys) hero.currentMana = Math.min(hero.maxMana, hero.currentMana);
      } else {
        this._consumeComponents(hero, EQUIPMENT[cId].recipe);
      }
    }
  }

  // Compte les slots d'inventaire libérés récursivement
  _slotsFreedRecursive(ownedCopy, recipe) {
    let freed = 0;
    for (const cId of recipe) {
      const idx = ownedCopy.indexOf(cId);
      if (idx !== -1) { ownedCopy.splice(idx, 1); freed++; }
      else { freed += this._slotsFreedRecursive(ownedCopy, EQUIPMENT[cId].recipe); }
    }
    return freed;
  }

  buyItem(itemId) {
    const item = EQUIPMENT[itemId];
    const hero = this.currentHero;

    if (!this.canBuy)                 { this.addLog('Achat impossible après une action !'); return false; }
    if (this.actionsUsed >= MAX_ACTIONS) { this.addLog('Limite d\'actions atteinte !');     return false; }

    if (item.roleRestriction && hero.roleId !== item.roleRestriction)
      { this.addLog(`${item.name} est réservé aux ${item.roleRestriction}s !`); return false; }
    if (item.isStarter && hero.items.some(id => EQUIPMENT[id]?.isStarter))
      { this.addLog('Vous possédez déjà un item Starter !'); return false; }
    // Calculer les slots libérés et bottes récursivement
    const _ownedComps = [...hero.items];
    const slotsFreed  = this._slotsFreedRecursive(_ownedComps, item.recipe);
    const bootsFreed  = this._bootsFreed(hero, item.recipe);
    const bootsInInv = hero.items.filter(id => EQUIPMENT[id]?.isBoots).length;
    if (item.isBoots && bootsInInv - bootsFreed >= 1)
      { this.addLog('Vous portez déjà des bottes !'); return false; }
    if (hero.items.length - slotsFreed >= 6)
      { this.addLog('Inventaire plein (6 items maximum) !'); return false; }

    const cost = this.getBuyCost(hero, itemId);
    if (hero.gold < cost) { this.addLog('Pas assez d\'or !'); return false; }

    // Annulation (1.6.3) : état du héros juste avant l'achat (valeurs simples + inventaire)
    const _undo = {
      hero, itemId, cost,
      snap: Object.fromEntries(Object.entries(hero).filter(([, v]) => v === null || typeof v !== 'object')),
      items: [...hero.items],
      movementLeft: this.movementLeft, autoAttacksAllowed: this.autoAttacksAllowed, actionsUsed: this.actionsUsed,
    };

    // Attaques de base des objets avant l'achat (plafond 1.7.0 : seul l'écart plafonné compte ce tour)
    const _aaCapBefore = this._cappedItemAA(hero);
    const _aaAllowedBefore = this.autoAttacksAllowed;

    // Consommer récursivement tous les composants (y compris les sous-composants d'items intermédiaires manquants)
    this._consumeComponents(hero, item.recipe);

    hero.gold -= cost;

    const _isSinys = isRageHero(hero);
    const _MANA_STATS = new Set(['maxMana', 'manaRegen', 'manaRegenPct', 'manaOnSpell', 'manaOnAutoAttack', 'manaOnSpellMax']);
    Object.entries(item.stats).forEach(([stat, val]) => {
      if (_isSinys && _MANA_STATS.has(stat)) return;
      hero[stat] += val;
      if (stat === 'maxHP')           hero.currentHP   = Math.min(hero.maxHP,   hero.currentHP   + val);
      if (stat === 'maxMana')         hero.currentMana = Math.min(hero.maxMana, hero.currentMana + val);
      if (stat === 'pm')              this.movementLeft += val;
      if (stat === 'extraAutoAttacks') this.autoAttacksAllowed += val;
    });

    if (item.instant?.currentHP)
      hero.currentHP = Math.min(hero.maxHP, hero.currentHP + item.instant.currentHP);

    if (!item.consumable) {
      hero.items.push(itemId);
      this.stats.recordItemBought(hero.id, itemId);
    }
    this.autoAttacksAllowed = Math.max(1, _aaAllowedBefore + this._cappedItemAA(hero) - _aaCapBefore);
    this._recalcDynamicStats(hero);

    this.actionsUsed++;
    const verb = slotsFreed === item.recipe.length ? 'forge' : slotsFreed > 0 ? 'assemble' : 'achète';
    this.addLog(`${hero.name} ${verb} ${item.name} (−${cost}g) → reste ${hero.gold}g`);
    if (itemId === 'bouclier_protecteur_divin') this._recalcBPDShield();
    _undo.actionsAfter = this.actionsUsed;
    (this._buyUndo ||= []).push(_undo);
    if (this.ui) this.ui.closeShop();
    return true;
  }

  // ── Annuler un achat (1.6.3) ──────────────────────────────
  // Possible tant que le héros n'a rien fait d'autre depuis : ni déplacement, attaque, sort
  // (compteur d'actions inchangé, boutique encore ouverte), ni vente, ni loup (pile vidée).
  // Plusieurs achats du tour s'annulent un par un, du plus récent au plus ancien.
  canUndoBuy() {
    const u = this._buyUndo?.[this._buyUndo.length - 1];
    if (!u) return !!this._remoteCanUndoBuy;   // invité en ligne : valeur envoyée par l'hôte
    return this.phase === 'playing' && this.canBuy && u.hero === this.currentHero && u.actionsAfter === this.actionsUsed;
  }

  undoBuy() {
    if (!this._buyUndo?.length || !this.canUndoBuy()) { this.addLog('Rien à annuler !'); return false; }
    const u = this._buyUndo.pop();
    const hero = u.hero;
    // valeurs simples remises comme avant l'achat (or, stats, PV, mana, compteurs d'objets…)
    for (const [k, v] of Object.entries(hero)) if ((v === null || typeof v !== 'object') && !(k in u.snap)) delete hero[k];
    Object.assign(hero, u.snap);
    hero.items = u.items;
    this.movementLeft = u.movementLeft;
    this.autoAttacksAllowed = u.autoAttacksAllowed;
    this.actionsUsed = u.actionsUsed;
    if (!hero.items.includes(u.itemId)) this.stats?.unrecordItemBought?.(hero.id, u.itemId);
    if (u.itemId === 'bouclier_protecteur_divin') this._recalcBPDShield();
    this.addLog(`${hero.name} annule l'achat de ${EQUIPMENT[u.itemId].name} (+${u.cost}g) → ${hero.gold}g`);
    return true;
  }

  sellItem(itemId) {
    const hero = this.currentHero;
    const item = EQUIPMENT[itemId];
    if (!item) return false;
    const idx = hero.items.indexOf(itemId);
    if (idx === -1) return false;
    this._buyUndo = [];   // une vente empêche d'annuler les achats précédents
    // Retirer les bonus dynamiques avant de vendre
    if (itemId === 'coeur_du_monde' && hero._coeurMondeStacks > 0) {
      hero.ap            -= hero._coeurMondeStacks * 15;
      hero.healEfficiency = Math.max(0, (hero.healEfficiency || 0) - hero._coeurMondeStacks * 2);
      hero._coeurMondeStacks = 0;
    }
    if (itemId === 'minor_mage_ring' && hero.mageRingStacks > 0) {
      hero.ap -= hero.mageRingStacks * 5;
      hero.mageRingStacks = 0;
      hero.mageRingDecay = 0;
    }
    hero.items.splice(idx, 1);
    const _isSinysSell = isRageHero(hero);
    const _MANA_STATS_SELL = new Set(['maxMana', 'manaRegen', 'manaRegenPct', 'manaOnSpell', 'manaOnAutoAttack', 'manaOnSpellMax']);
    Object.entries(item.stats).forEach(([stat, val]) => {
      if (_isSinysSell && _MANA_STATS_SELL.has(stat)) return;
      hero[stat] -= val;
      if (stat === 'pm') this.movementLeft = Math.max(0, this.movementLeft - val);
    });
    hero.currentHP = Math.min(hero.maxHP, hero.currentHP);
    if (!_isSinysSell) hero.currentMana = Math.min(hero.maxMana, hero.currentMana);
    const refund = Math.floor(item.totalCost * 0.8);
    hero.gold += refund;
    this.addLog(`${hero.name} vend ${item.name} → +${refund}g`);
    this._recalcDynamicStats(hero);
    return true;
  }

  // ============================================================
  // MOVEMENT
  // ============================================================

  moveHero(tx, ty) {
    const hero = this.currentHero;
    if (!hero) return false;
    if (hero.rootTurns > 0)             { this.addLog(`${hero.name} est immobilisé — déplacement bloqué !`); return false; }
    if (this.movementLeft <= 0)         { this.addLog('Plus de PM !');                   return false; }
    if (this.actionsUsed >= MAX_ACTIONS) { this.addLog('Limite d\'actions atteinte !'); return false; }

    // Cupidon R — Zone d'amour fou : forcer le déplacement aléatoire
    const amourZone = this.amourFouZones.find(z =>
      hero.playerIdx !== z.caster.playerIdx &&
      Math.abs(hero.position.x - z.cx) + Math.abs(hero.position.y - z.cy) <= z.size
    );
    if (amourZone) {
      const directions = [
        { dx: 1, dy: 0 },   // Est
        { dx: -1, dy: 0 },  // Ouest
        { dx: 0, dy: 1 },   // Sud
        { dx: 0, dy: -1 }   // Nord
      ];
      let moved = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const dir = directions[Math.floor(this.rng.next() * directions.length)];
        const nx = hero.position.x + dir.dx;
        const ny = hero.position.y + dir.dy;
        if (!this._wallFor(nx, ny, hero) && !this.getHeroAt(nx, ny)) {
          hero.position = { x: nx, y: ny };
          this.movementLeft = Math.max(0, this.movementLeft - 1);
          this.actionsUsed++;
          this.addLog(`${hero.name} — Zone d'amour fou : déplacé aléatoirement en (${nx},${ny})`);
          moved = true;
          break;
        }
      }
      if (!moved) {
        this.addLog(`${hero.name} — Zone d'amour fou : pas de case libre !`);
      }
      if (hero.roleId === 'roam') this._checkBrownCollection(hero);
      this._checkPibotBattery(hero);
      this._checkSylviaTree(hero);
      this._checkTrap(hero);
      this._checkBombZone(hero);
      return true;
    }

    if (isWall(tx, ty))               { this.addLog('Destination invalide !'); return false; }
    const _heroTrapBlocked = new Set(
      this.traps.filter(t => t.playerIdx !== hero.playerIdx && !(t.x === tx && t.y === ty))
               .map(t => `${t.x},${t.y}`)
    );
    const result = this._dijkstraPath(hero.position, { x: tx, y: ty }, _heroTrapBlocked, hero);
    if (!result)                      { this.addLog('Chemin inaccessible !'); return false; }
    if (result.cost > this.movementLeft) { this.addLog('Pas assez de PM !'); return false; }
    // Glyphes de Douleur ennemies : chemin réellement suivi (PM dépensés dans chaque glyphe)
    let _pathSteps = null;
    const _painGlyphs = this.glyphs.filter(g => g.type === 'pain' && g.playerIdx !== hero.playerIdx);
    if (_painGlyphs.length) {
      const _avoid = new Uint8Array(_N2);
      for (const g of _painGlyphs) for (const c of g.cells)
        if (c.x >= 0 && c.x < MAP_SIZE && c.y >= 0 && c.y < MAP_SIZE) _avoid[c.y * MAP_SIZE + c.x] = 1;
      _pathSteps = this._lastPathSteps(hero.position.y * MAP_SIZE + hero.position.x, ty * MAP_SIZE + tx, _avoid);
    }

    hero.position     = { x: tx, y: ty };
    this.movementLeft -= result.cost;
    // Passif Atrenus (1.7.0) : +10 mana par PM dépensé
    if (hero.passive === 'atrenus_passive' && result.cost > 0) {
      const _atGain = Math.min(hero.maxMana - hero.currentMana, 10 * result.cost);
      if (_atGain > 0) {
        hero.currentMana += _atGain;
        this.addLog(`${hero.name} — Passif : +${_atGain} mana`);
      }
    }
    this.actionsUsed++;
    this.canBuy = false;
    // Hornet — marquer qu'elle a utilisé des PM
    if (hero.passive === 'hornet_passive') hero.hornetDidNotUsePMThisTurn = false;
    this.addLog(`${hero.name} → (${tx},${ty}) [−${result.cost} PM, reste ${this.movementLeft}]`);
    if (hero.roleId === 'roam') this._checkBrownCollection(hero);
    this._checkPibotBattery(hero);
    this._checkSylviaTree(hero);
    this._feninoRCheckAdjacent(hero);
    this._checkTrap(hero, _pathSteps);
    this._checkBombZone(hero);
    return true;
  }

  // Dijkstra: orthogonal = 1 PM, diagonal = 2 PM. Heroes (allies & enemies) bloquent le passage.
  // ── Moteur de recherche de chemin commun (algorithme de Dial : file à « seaux » par coût,
  // coûts entiers 1/2) — mêmes règles de passage que les versions d'origine (gardées dans
  // tests/fixtures/legacy/game.js, comparées par les tests), sans chaînes ni tri.
  //   blockKind : _block[i] = 1 (héros) / 2 (case interdite) — préparé par l'appelant
  //   ghost     : murs et héros traversables (Danse des morts) ; les cases « 2 » restent interdites
  //   noExpand  : grille optionnelle des cases dont on ne repart pas (pièges ennemis)
  //   onSettle(i, cost) : appelée une fois par case atteinte, dans l'ordre des coûts croissants ;
  //                       renvoyer true pour arrêter la recherche.
  _dial(startIdx, maxCost, ghost, noExpand, onSettle) {
    const N = MAP_SIZE;
    _dist.fill(_INF);
    _done.fill(0);
    const buckets = [[startIdx]];
    _dist[startIdx] = 0;
    let pending = 1;
    for (let c = 0; pending > 0; c++) {
      const b = buckets[c];
      if (!b) continue;
      for (let bi = 0; bi < b.length; bi++) {
        const i = b[bi];
        pending--;
        if (_done[i] || _dist[i] !== c) continue;
        _done[i] = 1;
        if (onSettle(i, c)) return;
        if (noExpand && noExpand[i]) continue;
        const x = i % N, y = (i - x) / N;
        for (let k = 0; k < 8; k++) {
          const nb = _NB[k];
          const nx = x + nb[0], ny = y + nb[1];
          if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
          if (_cornerCut(x, y, nb[0], nb[1], ghost)) continue;   // entre deux pièges ennemis
          const j = ny * N + nx;
          const bk = _block[j];
          if (bk === 2) continue;
          if (!ghost && (bk === 1 || WALL_GRID[j] === 1)) continue;
          const nc = c + nb[2];
          if (nc > maxCost || nc >= _dist[j]) continue;
          _dist[j] = nc;
          (buckets[nc] ??= []).push(j);
          pending++;
        }
      }
      buckets[c] = undefined;
    }
  }

  // Marque dans _block les héros vivants (sauf le héros courant) : ils bloquent le passage.
  _markHeroBlocks() {
    _block.fill(0);
    const cur = this.currentHero;
    for (const p of this.players) for (const h of p.heroes) {
      if (h.isAlive && h !== cur && h.position) _block[h.position.y * MAP_SIZE + h.position.x] = 1;
    }
  }

  // Dijkstra: orthogonal = 1 PM, diagonal = 2 PM. Heroes (allies & enemies) bloquent le passage.
  // trapHero : héros qui se déplace — ses pièges ennemis ferment les passages en diagonale (_cornerCut)
  _dijkstraPath(from, to, extraBlocked = null, trapHero = null) {
    if (from.x === to.x && from.y === to.y) return { cost: 0 };
    const ghost = !!(this.currentHero?.items.includes('danse_des_morts'));
    this._markHeroBlocks();
    this._markTrapCorners(trapHero);
    // Hors carte : jamais atteignable (l'ancienne version explorait tout puis renvoyait null)
    if (!(to.x >= 0 && to.x < MAP_SIZE && to.y >= 0 && to.y < MAP_SIZE)) return null;
    // Destination ne peut pas être sur un héros ni un mur (même en ghost)
    if (_block[to.y * MAP_SIZE + to.x] === 1) return null;
    if (isWall(to.x, to.y)) return null;
    if (extraBlocked) for (const key of extraBlocked) {
      const [ex, ey] = key.split(',').map(Number);
      if (ex >= 0 && ex < MAP_SIZE && ey >= 0 && ey < MAP_SIZE) _block[ey * MAP_SIZE + ex] = 2;
    }
    if (from === this.currentHero?.position) this._markUltimateGlyphCage();
    if (trapHero) this._markNovaWalls(trapHero);
    const target = to.y * MAP_SIZE + to.x;
    let found = -1;
    this._dial(from.y * MAP_SIZE + from.x, _INF, ghost, null, (i, c) => {
      if (i === target) { found = c; return true; }
      return false;
    });
    return found >= 0 ? { cost: found } : null;
  }

  getReachableCells(blockTraps = true) {
    const hero = this.currentHero;
    // (héros mort pendant son propre tour : plus de position, aucun déplacement possible)
    if (!hero || !hero.position || this.movementLeft === 0) return [];
    const ghost = !!(hero.items.includes('danse_des_morts'));
    this._markHeroBlocks();
    this._markUltimateGlyphCage();
    this._markNovaWalls(hero);
    this._markTrapCorners(blockTraps ? hero : null);
    let noExpand = null;
    if (blockTraps) {
      for (const t of this.traps) {
        if (t.playerIdx === hero.playerIdx) continue;
        (noExpand ??= new Uint8Array(_N2))[t.y * MAP_SIZE + t.x] = 1;
      }
    }
    const start = hero.position.y * MAP_SIZE + hero.position.x;
    const cells = [];
    // Destinations : cases libres (ni mur, ni héros) à coût ≤ PM restants
    this._dial(start, this.movementLeft, ghost, noExpand, (i, c) => {
      if (i !== start && WALL_GRID[i] !== 1 && _block[i] !== 1) cells.push({ x: i % MAP_SIZE, y: (i / MAP_SIZE) | 0 });
      return false;
    });
    return cells;
  }

  getTrapBlockedCells() {
    const hero = this.currentHero;
    if (!hero || this.movementLeft === 0 || !this.traps.some(t => t.playerIdx !== hero.playerIdx)) return [];
    const withTraps    = new Set(this.getReachableCells(true).map(c => `${c.x},${c.y}`));
    const withoutTraps = this.getReachableCells(false);
    return withoutTraps.filter(c => !withTraps.has(`${c.x},${c.y}`));
  }

  // ============================================================
  // AUTO-ATTACK
  // ============================================================

  // Toute action qui peut poser un contrôle (CC) est suivie du déclenchement automatique de la
  // Statue magique de Voodoo (patch 1.3 : le sort n'est plus un actif).
  autoAttack(targetHero) {
    const attacker = this.currentHero;
    const center = targetHero?.position;
    const out = {};
    this._aaSource = attacker;
    const ok = this._autoAttackCore(targetHero, null, out);
    // Arc Multiple (1.7.0) : l'attaque touche aussi les héros ennemis à ≤ 5 cases de la cible,
    // à 60 % des dégâts et des effets à l'impact (sans consommer d'attaque ni d'effets « par attaque »)
    if (ok && out.raw != null && center && attacker?.isAlive && attacker.items.includes('arc_multiple')) {
      const others = this._getEnemies(attacker.playerIdx).filter(e =>
        e !== targetHero && e.isAlive && e.position && this._manhattan(center, e.position) <= 5);
      this._splashScale = attacker;
      for (const e of others) if (e.isAlive && attacker.isAlive) this._autoAttackCore(e, { raw: out.raw, name: 'Arc Multiple', splash: true });
      this._splashScale = null;
      this._checkGameOver();
    }
    this._aaSource = null;
    if (ok) this._voodooAutoStatue();
    this._shieldCutCheck();
    return ok;
  }

  // `beam` (Zaler Q — Laser Beam, voir _zalerBeam) : { raw, name }. Le coup est traité comme une
  // attaque de base renforcée sur cible unique : dégâts de base remplacés par `raw`, pas de
  // critique, tous les effets « on hit » / « attaque renforcée » des objets et des runes, mais
  // sans vérification de portée/LdV (faite par le sort) et sans consommer l'attaque de base,
  // l'action ni une éventuelle attaque renforcée en attente (le sort compte lui-même son action).
  // `out` (facultatif) reçoit `raw`, les dégâts de base de l'attaque (Arc Multiple) ; `beam.splash` :
  // coup secondaire d'Arc Multiple (ni attaque renforcée ni effets « par attaque »).
  _autoAttackCore(targetHero, beam = null, out = null) {
    const attacker = this.currentHero;
    if (!attacker) return false;
    if (!beam && this.autoAttacksUsed >= this.autoAttacksAllowed) { this.addLog('Attaque de base déjà utilisée !'); return false; }
    this._recalcDynamicStats(attacker);   // 1.7.0 : AD du Masque du Dieu de la Guerre à jour (soins depuis)
    if (!beam && this.actionsUsed >= MAX_ACTIONS)  { this.addLog('Limite d\'actions atteinte !');    return false; }
    if (targetHero.playerIdx === attacker.playerIdx) { this.addLog('Cible alliée !');       return false; }

    // Canon de Feu (1.7.0) : attaque chargée (énergie à 100 %) → +2 PO et +40 dégâts magiques
    const _canonShot = !beam && !!attacker.canonCharged && attacker.items.includes('canon_de_feu');
    const effectivePO = this._aaPO(attacker);
    if (!beam && this._manhattan(attacker.position, targetHero.position) > effectivePO)
      { this.addLog('Cible hors de portée !'); return false; }
    if (!beam && attacker.passive !== 'layia_passive' && !this._hasLineOfSight(attacker.position, targetHero.position))
      { this.addLog('Pas de ligne de vue !'); return false; }
    // Capturée avant les dégâts : targetHero.position devient null si cette attaque tue la
    // cible, mais les effets déclenchés après le coup (ex. Hydre de Poséidon) doivent quand
    // même se situer là où le coup a porté.
    const targetHeroDeathPosition = targetHero.position;
    // Lame de Nargoth — Embuscade (1.7.0) : 1re attaque du tour après 2 tours sans blesser d'ennemi
    const _ambush = !beam && this.autoAttacksUsed === 0 && attacker.items.includes('lame_de_nargoth')
      && this.globalTurn - (attacker._lastHitEnemyTurn ?? -99) >= 2;
    // Énergie (1.7.0) : +25 % par attaque de base ; à 100 % elle est consommée
    if (_canonShot) attacker.canonCharged = false;
    let _elecFire = !beam && this._energyTick(attacker, 'lame_electrique', 'elecEnergy');
    if (!beam && this._energyTick(attacker, 'canon_de_feu', 'canonEnergy')) {
      attacker.canonCharged = true;
      this.addLog(`${attacker.name} — Canon de Feu : prochaine attaque chargée (+2 PO)`);
    }

    // Passif Decigeno : consume PM restants → +15% dégâts par PM
    if (!beam && attacker.passive === 'decigeno_passive' && this.movementLeft > 0) {
      const pmLeft = this.movementLeft;
      const bonus  = 15 * pmLeft;
      attacker.decigenoDmgPct = (attacker.decigenoDmgPct || 0) + bonus;
      this.movementLeft       = 0;
      this.addLog(`${attacker.name} — Passif : consume ${pmLeft} PM → +${bonus}% dégâts`);
    }

    // Passif Layia : frappe tous les ennemis à portée effective
    if (!beam && attacker.passive === 'layia_passive') {
      const targets = this._getEnemies(attacker.playerIdx).filter(e =>
        e.position && this._manhattan(attacker.position, e.position) <= effectivePO
      );
      const bonusFlat = attacker.layiaBonusNextAttack || 0;
      attacker.layiaBonusNextAttack = 0;
      const wasEmpowered  = !!attacker.empoweredAttack;
      const empowered     = attacker.empoweredAttack;
      const hadSpellBonus = wasEmpowered || bonusFlat > 0;
      if (wasEmpowered) attacker.empoweredAttack = null;
      const armorPen = this._armorPenFlat(attacker);
      const armorPenPct = (attacker.items.includes('arc_perforant_anges') || attacker.items.includes('arc_des_morts')) ? 35 : attacker.items.includes('arc_percant') ? 20 : 0;
      // Famille Lame Bleue : 1 déclenchement par tour (toutes les cibles de cette attaque en profitent)
      const bladeOk = targets.length > 0 && this._bladeProc(attacker, hadSpellBonus);
      targets.forEach(e => {
        const isCrit = (attacker.critChance || 0) > 0 && this.rng.next() * 100 < attacker.critChance;
        const _critMult = this._aaCritMult(attacker);
        // Bouclier Anticritique (1.7.0) : −35 % sur les coups critiques reçus
        const _antiCrit = isCrit && e.items?.includes('bouclier_anticritique') ? 0.65 : 1;
        const rawBase = Math.floor((attacker.ad * AA_AD_RATIO + bonusFlat) * (isCrit ? _critMult : 1) * _antiCrit);
        // Passif Abysses mixtes : 0,9×AD phys + 0,9×AP mag + 0,1×AD bruts + 0,1×AP bruts
        if (attacker.passive === 'abyss_passive') {
          const _abAP   = this._effectiveAP(attacker);
          const physDmg = this._reduceDmg(Math.floor(0.9 * attacker.ad), 'physical', e, armorPen, 0, armorPenPct);
          const magDmg  = this._reduceDmg(Math.floor(0.9 * _abAP), 'magical', e);
          const rawDmg  = Math.floor(0.1 * attacker.ad + 0.1 * _abAP);
          this._applyDamage(e, physDmg, attacker, 'physical');
          if (e.isAlive) this._applyDamage(e, magDmg, attacker, 'magical');
          if (e.isAlive && rawDmg > 0) this._applyDamage(e, rawDmg, attacker, 'raw');
          this.addLog(`${attacker.name} → ${e.name}: −${physDmg} phys −${magDmg} mag −${rawDmg} bruts (Abysses)`);
          this._applyHemorrhage(attacker, e);
          return;
        }
        let dmg = this._reduceDmg(rawBase, 'physical', e, armorPen, 0, armorPenPct);
        let empMagicalDmg = 0;
        if (wasEmpowered) {
          if (empowered.damageType === 'magical') {
            const rawEmp = Math.floor(
              (empowered.baseDamage || 0) +
              this._effectiveAP(attacker) * (empowered.apRatio || 0) +
              (attacker.shield || 0) * (empowered.shieldRatio || 0)
            );
            empMagicalDmg = this._reduceDmg(rawEmp, 'magical', e, 0, 0);
          } else {
            const empBonus = this._reduceDmg(
              Math.floor(attacker.ad * (empowered.adRatio || 0) + this._effectiveAP(attacker) * (empowered.apRatio || 0)),
              'physical', e, armorPen, 0, armorPenPct
            );
            dmg += empBonus;
          }
        }
        // Passif Lame Bleue : +1,2×AD de base sur attaque renforcée (1 fois par tour ; 1.7.0, avant 1,5)
        const hasBlade = bladeOk === 'blue_blade';
        if (hasBlade) {
          dmg += this._reduceDmg(Math.floor(this._baseAD(attacker) * 1.2), 'physical', e, armorPen, 0, armorPenPct);
        }
        if (empMagicalDmg > 0) {
          this._applyDamage(e, empMagicalDmg, attacker, 'magical');
          this.addLog(`${attacker.name} — Rock and Roll : +${empMagicalDmg} dégâts magiques${hasBlade ? ' (Lame Bleue)' : ''}`);
        }
        // Passif Trinité Sacrée : +3×AD de base dégâts physiques sur attaque renforcée (1.6.0)
        if (bladeOk === 'holy_trinity' && e.isAlive) {
          const _htDmg = this._reduceDmg(Math.floor(this._baseAD(attacker) * 3), 'physical', e, armorPen, 0, armorPenPct);
          if (_htDmg > 0) { this._applyDamage(e, _htDmg, attacker, 'physical'); this.addLog(`${attacker.name} — Trinité Sacrée : +${_htDmg} dégâts physiques`); }
        }
        // Passif Gantelet Refroidissant : +3×Armure% + 2×AD de base dégâts magiques sur attaque renforcée (1.6.0)
        if (bladeOk === 'gantelet_refroidissant' && e.isAlive) {
          const _ganArmor = attacker.armor;
          const _ganDmg = this._reduceDmg(Math.floor(_ganArmor * 3 + this._baseAD(attacker) * 2), 'magical', e);
          if (_ganDmg > 0) { this._applyDamage(e, _ganDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Gantelet Refroidissant : +${_ganDmg} dégâts magiques`); }
        }
        this._applyDamage(e, dmg, attacker, 'physical', rawBase);
        // Passif Arc Perforant des Anges : 0–30% bonus selon HP max cible (0% à 1000, 30% à 4000)
        if (attacker.items.includes('arc_perforant_anges') && e.isAlive) {
          const _apaBonusPct = Math.min(30, Math.max(0, (e.maxHP - 1000) / 3000 * 30)) / 100;
          if (_apaBonusPct > 0) {
            const _apaBonusDmg = this._reduceDmg(Math.floor(dmg * _apaBonusPct), 'physical', e, armorPen, 0, armorPenPct);
            if (_apaBonusDmg > 0) { this._applyDamage(e, _apaBonusDmg, attacker, 'physical'); this.addLog(`${attacker.name} — Arc des Anges : +${_apaBonusDmg} dégâts (${Math.round(_apaBonusPct * 100)}%)`); }
          }
        }
        this._applyHemorrhage(attacker, e);
        // Passif Gelure (Gantelet Refroidissant) : slow + zone si attaque boostée
        if (bladeOk === 'gantelet_refroidissant' && e.isAlive) {
          this._applyGelure(attacker, e, dmg + empMagicalDmg);
        }
        // Épée de l'Ange (1.7.0) : +1,2 % du mana max en dégâts physiques (avant 5 %)
        if (attacker.items.includes('epee_ange') && e.isAlive) {
          const manaDmg = this._reduceDmg(Math.floor(attacker.maxMana * 0.012), 'physical', e, armorPen);
          if (manaDmg > 0) { this._applyDamage(e, manaDmg, attacker, 'physical'); this.addLog(`${attacker.name} — Épée de l'Ange : −${manaDmg} HP`); }
        }
        // Passif Lame Électrique : 80 dégâts magiques en chaîne quand l'énergie atteint 100 %
        if (_elecFire && e.position) {
          this._applyLameElectrique(attacker, e);
          _elecFire = false;
        }
        // Canon de Feu : attaque chargée → +40 dégâts magiques
        if (_canonShot && e.isAlive) this._canonHit(attacker, e);
        if (_ambush && e.isAlive) this._nargothAmbush(attacker, e);
        // Passif Épée Magique : +0,75×AP dégâts magiques sur attaque renforcée
        const hasMagicSword = hadSpellBonus && attacker.items.includes('magic_sword');
        if (hasMagicSword && e.isAlive) {
          const _msDmg = this._reduceDmg(Math.floor(this._effectiveAP(attacker) * 0.75), 'magical', e);
          if (_msDmg > 0) { this._applyDamage(e, _msDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Épée Magique : +${_msDmg} dégâts magiques`); }
        }
        const tag = [isCrit ? 'CRITIQUE' : null, wasEmpowered ? 'renforcé' : null, bonusFlat > 0 ? 'Petit Bond' : null, hasBlade ? 'Lame Bleue' : null, hasMagicSword ? 'Épée Magique' : null, armorPen > 0 ? 'Létalité' : null].filter(Boolean).join(', ');
        this.addLog(`${attacker.name} → ${e.name}: −${dmg} HP${tag ? ` (${tag})` : ''}`);
        // Passif Faux Bleue du Mal : +3×AD de base dégâts physiques sur attaque améliorée (1.6.0 ; mana : _onHitPerAttack)
        if (bladeOk === 'faux_bleue_du_mal' && e.isAlive) {
          const _fbBonus = this._reduceDmg(Math.floor(this._baseAD(attacker) * 3), 'physical', e, armorPen, 0, armorPenPct);
          if (_fbBonus > 0) { this._applyDamage(e, _fbBonus, attacker, 'physical'); this.addLog(`${attacker.name} — Faux Bleue : +${_fbBonus} dégâts physiques`); }
        }
        const _doubleOnHitL = attacker.items.includes('epee_double_feu');
        const _onHitPassesL = _doubleOnHitL ? 2 : 1;
        // Enchanteur Rouge (1.7.0) : +20 dégâts magiques par attaque de base pendant le bonus
        if ((attacker.enchanteurUntil || 0) > this.globalTurn && e.isAlive) this._enchanteurHit(attacker, e);
        // Lame Hachoir (1.7.0) : +30 dégâts magiques par attaque de base
        for (let _h = 0; _h < _onHitPassesL; _h++) {
          if (!attacker.items.includes('lame_hachoir') || !e.isAlive) break;
          const lhDmg = this._reduceDmg(30, 'magical', e);
          if (lhDmg > 0) { this._applyDamage(e, lhDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Lame Hachoir : −${lhDmg} dégâts magiques`); }
        }
        // Passif Poignard de Dieu : 0.35×AP dégâts magiques bonus
        for (let _h = 0; _h < _onHitPassesL; _h++) {
          if (!attacker.items.includes('poignard_de_dieu') || !e.isAlive) break;
          const pdgRaw = Math.floor(15 + 0.15 * this._effectiveAP(attacker));   // 1.7.0 : avant 0,35×AP
          const pdgDmg = this._reduceDmg(pdgRaw, 'magical', e);
          if (pdgDmg > 0) { this._applyDamage(e, pdgDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Poignard de Dieu : −${pdgDmg} dégâts magiques`); }
        }
        // Passif Salena : 0.3×AP dégâts magiques bonus
        for (let _h = 0; _h < _onHitPassesL; _h++) {
          if (attacker.passive !== 'salena_passive' || !e.isAlive) break;
          const salRaw = Math.floor(20 + 0.3 * this._effectiveAP(attacker));   // 1.6.0 : 20 + 0,3 AP
          const salDmg = this._reduceDmg(salRaw, 'magical', e);
          if (salDmg > 0) { this._applyDamage(e, salDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Passif : −${salDmg} dégâts magiques`); }
        }
        // Découpage : 2%+0.035×AP HP max cible en dégâts bruts
        if (attacker.decoupageActive && e.isAlive) {
          const decRaw = Math.floor(0.02 * e.maxHP + 0.035 * this._effectiveAP(attacker));
          if (decRaw > 0) { this._applyDamage(e, decRaw, attacker, 'raw'); this.addLog(`${attacker.name} — Découpage : −${decRaw} dégâts bruts`); }
        }
        // Passif Sylvia — bonus AA d'arbre : +0,4 AP dégâts magiques
        if (attacker.passive === 'sylvia_passive' && attacker.sylviaAABonusActive && e.isAlive) {
          const _sylvBonus = Math.floor(0.4 * this._effectiveAP(attacker));
          if (_sylvBonus > 0) {
            const _sylvDmg = this._reduceDmg(_sylvBonus, 'magical', e);
            if (_sylvDmg > 0) { this._applyDamage(e, _sylvDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Arbre : +${_sylvDmg} dégâts magiques`); }
          }
        }
      });
      if (!targets.length) this.addLog(`${attacker.name} — Aucune cible à portée`);
      // Dague du Soldat : bouclier +25 par cible touchée (toutes distances)
      if (attacker.items.includes('soldier_dagger') && targets.length > 0) {
        attacker.daggerShield = (attacker.daggerShield || 0) + 25 * targets.length;
        this.addLog(`${attacker.name} — Passif Dague : bouclier +${25 * targets.length}`);
      }
      // Passif Lame du Diable : % des HP max de la cible (voir _diablePct) sur chaque cible
      if (attacker.items.includes('lame_du_diable')) {
        const _diableMelee = effectivePO - (_canonShot ? 2 : 0) <= 1;
        targets.forEach(e => {
          if (!e.isAlive) return;
          const diableDmg = this._reduceDmg(Math.floor(e.maxHP * this._diablePct(_diableMelee, attacker, e)), 'magical', e);
          this._applyDamage(e, diableDmg, attacker, 'magical');
          this.addLog(`${attacker.name} — Lame du Diable : −${diableDmg} dégâts magiques`);
        });
      }
      // Passif Ceinture Propulsée : +0,1×AP dégâts magiques par cible si dash ce tour
      if (attacker.ceinturePropulseeThisTurn) {
        targets.forEach(e => {
          if (!e.isAlive) return;
          const _cpDmg = this._reduceDmg(Math.floor(0.1 * this._effectiveAP(attacker)), 'magical', e);
          if (_cpDmg > 0) { this._applyDamage(e, _cpDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Ceinture Propulsée : +${_cpDmg} dégâts magiques`); }
        });
      }
      if (attacker.items.some(id => ['white_walker_hammer', 'holy_trinity', 'couperet_du_demon'].includes(id))
          && !attacker._walkerPMUsedThisTurn) {
        this.movementLeft = Math.min(attacker.pm, this.movementLeft + 1);
        attacker._walkerPMUsedThisTurn = true;
        this.addLog(`${attacker.name} — Passif : +1 PM`);
      }
      // Passif Cupidon : tracker les ennemis attaqués pour le passif Amour fou
      if (attacker.passive === 'cupidon_passive') {
        targets.forEach(e => attacker.cupidonAttackedThisTurn.add(e.instanceId));
      }

      // Passif Quackshot : Marque du Chasseur (Layia frappe plusieurs ennemis)
      if (attacker.passive === 'quackshot_passive' && targets.length > 0) {
        const mainTarget = targets[0];
        // Si change de cible, retirer les charges de l'ancienne cible
        if (attacker.quackshotCurrentTarget && attacker.quackshotCurrentTarget !== mainTarget.instanceId) {
          delete attacker.quackshotCharges[attacker.quackshotCurrentTarget];
          this.addLog(`${attacker.name} — Marque retirée de l'ancienne cible`);
        }
        // Ajouter une charge à chaque cible touchée (2 si Épée de Double Feu)
        const _quackCharges = attacker.items.includes('epee_double_feu') ? 2 : 1;
        targets.forEach(e => {
          attacker.quackshotCharges[e.instanceId] = (attacker.quackshotCharges[e.instanceId] || 0) + _quackCharges;
          this.addLog(`${attacker.name} → ${e.name} — Marque: +${_quackCharges} charge(s) (total: ${attacker.quackshotCharges[e.instanceId]})`);
        });
        attacker.quackshotCurrentTarget = mainTarget.instanceId;
      }

      this._onHitPerAttack(attacker);
      // Passif Cœur de Titane : +2% HP max par ennemi attaqué (max 1 fois/tour/ennemi)
      if (attacker.items.includes('coeur_de_titane')) {
        targets.forEach(e => {
          if (!(attacker._titanHeartThisTurn || new Set()).has(e.instanceId)) {
            if (!attacker._titanHeartThisTurn) attacker._titanHeartThisTurn = new Set();
            attacker._titanHeartThisTurn.add(e.instanceId);
            const gain = Math.floor(attacker.maxHP * 0.03);
            attacker.maxHP += gain; attacker.currentHP += gain;
            const titanDmg = this._reduceDmg(Math.floor(attacker.maxHP * 0.02), 'physical', e);
            if (titanDmg > 0) this._applyDamage(e, titanDmg, attacker, 'physical');
            this.addLog(`${attacker.name} — Cœur de Titane : +${gain} HP max, −${titanDmg} dégâts physiques`);
          }
        });
      }
      // Passif Épée de Mana : +manaOnAutoAttack Mana max par attaque de base (plafonné)
      if (attacker.manaOnAutoAttack > 0 && attacker.manaOnSpellGained < attacker.manaOnSpellMax) {
        const aaGain = Math.min(attacker.manaOnAutoAttack, attacker.manaOnSpellMax - attacker.manaOnSpellGained);
        attacker.maxMana += aaGain;
        attacker.manaOnSpellGained += aaGain;
        this.addLog(`${attacker.name} — Épée de Mana : +${aaGain} Mana max`);
        if (attacker.manaOnSpellGained >= attacker.manaOnSpellMax && attacker.items.includes('epee_de_mana'))
          this._transformItem(attacker, 'epee_de_mana', 'epee_ange');
      }
      // Passif Soif de vie (Hydre de Poséidon) : 1ère AA → 3% HP max physiques zone Manhattan ≤4
      if (attacker.items.includes('hydre_de_poseidon')) this._hydreSplash(attacker, targetHero, targetHeroDeathPosition);
      // Hache de Guerre / Lance du Héros / Fouet Tranchant (1.7.0) : 1re attaque de base du tour
      if (this.autoAttacksUsed === 0) this._firstAttackProcs(attacker, targetHero, targetHeroDeathPosition);
      // ── Hooks Runes (Layia) ──────────────────────────────
      if (attacker.runeId) {
        attacker._r2AaThisTurn = true;
        if (targetHero.isAlive) {
          if (attacker.runeId === 'attaque_rapide') this._attaqueRapideHit(attacker, targetHero);
          if (attacker.runeId === 'pied_leger' && !(attacker.runeCd > 0)) {
            const _r3HL = Math.floor((100 + 0.4 * attacker.ad + 0.4 * this._effectiveAP(attacker)) * (attacker.hemorrhageTurns > 0 ? 0.5 : 1) * (1 + (attacker.healEfficiency || 0) / 100));
            attacker.currentHP = Math.min(attacker.maxHP, attacker.currentHP + _r3HL);
            this.movementLeft += 1; this.addLog(`${attacker.name} — Pied Léger : +${_r3HL} HP, +1 PM`); attacker.runeCd = 4;
          }
          if (attacker.runeId === 'epees_en_cercle') this._epeesEnCercle(attacker, targetHero);
          if (attacker.runeId === 'poing_de_destinee' && !attacker._r12FirstAaDone) {
            attacker._r12FirstAaDone = true;
            const _r12DmgL = Math.floor(attacker.maxHP * 0.015);
            this._applyDamage(targetHero, _r12DmgL, attacker, 'physical');
            attacker.currentHP = Math.min(attacker.maxHP, attacker.currentHP + _r12DmgL);
            const _r12GL = attacker.po <= 1 ? 35 : 20;
            attacker.maxHP += _r12GL; attacker.currentHP += _r12GL;
            this.addLog(`${attacker.name} — Poing de Destinée : −${_r12DmgL} HP phys, +${_r12DmgL} HP, +${_r12GL} HP max`);
          }
        }
      }
      if (attacker._skjerPassiveFired) { attacker._skjerPassiveFired = undefined; /* (au lieu de delete : garde l'objet héros en mode rapide V8) */ } else { this.autoAttacksUsed++; }
      this._onysAddRage(attacker, 10);   // Onys (1.7.0) : +10 Rage par attaque de base
      this.actionsUsed++;
      this.canBuy = false;
      this._checkGameOver();
      return true;
    }

    // Attaque de base normale (cible unique)
    const bonusFlat2    = beam ? 0 : (attacker.layiaBonusNextAttack || 0);
    if (!beam) attacker.layiaBonusNextAttack = 0;
    const wasEmpowered  = !beam && !!attacker.empoweredAttack;
    const _splash = !!beam?.splash;
    const hadSpellBonus = (!!beam && !_splash) || wasEmpowered || bonusFlat2 > 0;
    const armorPen2 = this._armorPenFlat(attacker);
    const armorPenPct2 = (attacker.items.includes('arc_perforant_anges') || attacker.items.includes('arc_des_morts')) ? 35 : attacker.items.includes('arc_percant') ? 20 : 0;
    const isCrit2 = !beam && (attacker.critChance || 0) > 0 && this.rng.next() * 100 < attacker.critChance;
    const _critMult2 = this._aaCritMult(attacker);
    // Lance de l'Ange (1.7.0) : attaque prête → coup critique forcé à 0,6× le multiplicateur
    // (un vrai critique tiré au sort garde son multiplicateur normal, plus fort)
    const _angeReady = !beam && attacker.items.includes('lance_de_lange') && this.globalTurn >= (attacker.angeLanceCdTurn || 0);
    const _angeCrit = _angeReady && !isCrit2;
    const _critFactor2 = isCrit2 ? _critMult2 : _angeCrit ? 0.6 * _critMult2 : 1;
    // Bouclier Anticritique (1.7.0) : −35 % sur les coups critiques reçus
    const _antiCrit2 = (isCrit2 || _angeCrit) && targetHero.items?.includes('bouclier_anticritique') ? 0.65 : 1;
    const rawBase2 = beam ? beam.raw : Math.floor((attacker.ad * AA_AD_RATIO + bonusFlat2) * _critFactor2 * _antiCrit2);
    if (out && !beam && attacker.passive !== 'abyss_passive') out.raw = rawBase2;
    // Passif Abysses mixtes : 0,9×AD phys + 0,9×AP mag + 0,1×AD bruts + 0,1×AP bruts
    if (!beam && attacker.passive === 'abyss_passive') {
      const _abAP2  = this._effectiveAP(attacker);
      const physDmg2 = this._reduceDmg(Math.floor(0.9 * attacker.ad), 'physical', targetHero, armorPen2, 0, armorPenPct2);
      const magDmg2  = this._reduceDmg(Math.floor(0.9 * _abAP2), 'magical', targetHero);
      const rawDmg2  = Math.floor(0.1 * attacker.ad + 0.1 * _abAP2);
      this.addLog(`${attacker.name} attaque ${targetHero.name} — ${physDmg2} phys + ${magDmg2} mag + ${rawDmg2} bruts (Abysses)`);
      this._applyDamage(targetHero, physDmg2, attacker, 'physical');
      if (targetHero.isAlive) this._applyDamage(targetHero, magDmg2, attacker, 'magical');
      if (targetHero.isAlive) this._applyDamage(targetHero, rawDmg2, attacker, 'raw');
      if (_canonShot && targetHero.isAlive) this._canonHit(attacker, targetHero);
      if (_ambush && targetHero.isAlive) this._nargothAmbush(attacker, targetHero);
      if (_elecFire && targetHero.position) this._applyLameElectrique(attacker, targetHero);
      this._applyHemorrhage(attacker, targetHero);
      this._onHitPerAttack(attacker);
      // Passif Cœur de Titane : +3% HP max + 2% dégâts physiques par ennemi attaqué (max 1 fois/tour/ennemi)
      if (attacker.items.includes('coeur_de_titane') && !(attacker._titanHeartThisTurn || new Set()).has(targetHero.instanceId)) {
        if (!attacker._titanHeartThisTurn) attacker._titanHeartThisTurn = new Set();
        attacker._titanHeartThisTurn.add(targetHero.instanceId);
        const gain = Math.floor(attacker.maxHP * 0.03);
        attacker.maxHP += gain; attacker.currentHP += gain;
        const titanDmg = this._reduceDmg(Math.floor(attacker.maxHP * 0.02), 'physical', targetHero);
        if (titanDmg > 0) this._applyDamage(targetHero, titanDmg, attacker, 'physical');
        this.addLog(`${attacker.name} — Cœur de Titane : +${gain} HP max, −${titanDmg} dégâts physiques`);
      }
      // Passif Épée de Mana : +manaOnAutoAttack Mana max par attaque de base (plafonné)
      if (attacker.manaOnAutoAttack > 0 && attacker.manaOnSpellGained < attacker.manaOnSpellMax) {
        const aaGain = Math.min(attacker.manaOnAutoAttack, attacker.manaOnSpellMax - attacker.manaOnSpellGained);
        attacker.maxMana += aaGain;
        attacker.manaOnSpellGained += aaGain;
        this.addLog(`${attacker.name} — Épée de Mana : +${aaGain} Mana max`);
        if (attacker.manaOnSpellGained >= attacker.manaOnSpellMax && attacker.items.includes('epee_de_mana'))
          this._transformItem(attacker, 'epee_de_mana', 'epee_ange');
      }
      // Passif Ceinture Propulsée : +0,1×AP dégâts magiques si dash ce tour
      if (attacker.ceinturePropulseeThisTurn && targetHero.isAlive) {
        const _cpDmg = this._reduceDmg(Math.floor(0.1 * this._effectiveAP(attacker)), 'magical', targetHero);
        if (_cpDmg > 0) { this._applyDamage(targetHero, _cpDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Ceinture Propulsée : +${_cpDmg} dégâts magiques`); }
      }
      // Passif Soif de vie (Hydre de Poséidon) : 1ère AA → 3% HP max physiques zone Manhattan ≤4
      if (attacker.items.includes('hydre_de_poseidon')) this._hydreSplash(attacker, targetHero, targetHeroDeathPosition);
      // Hache de Guerre / Lance du Héros / Fouet Tranchant (1.7.0) : 1re attaque de base du tour
      if (this.autoAttacksUsed === 0) this._firstAttackProcs(attacker, targetHero, targetHeroDeathPosition);
      if (attacker.runeId) attacker._r2AaThisTurn = true;
      if (attacker._skjerPassiveFired) { attacker._skjerPassiveFired = undefined; /* (au lieu de delete : garde l'objet héros en mode rapide V8) */ } else { this.autoAttacksUsed++; }
      this._onysAddRage(attacker, 10);   // Onys (1.7.0) : +10 Rage par attaque de base
      this.actionsUsed++;
      this.canBuy = false;
      this._checkGameOver();
      return true;
    }
    let dmg = this._reduceDmg(rawBase2, 'physical', targetHero, armorPen2, 0, armorPenPct2);
    let empMagicalDmg2 = 0;
    let _hornetWMarked = false;
    if (wasEmpowered) {
      const emp2 = attacker.empoweredAttack;
      if (emp2.damageType === 'magical') {
        const rawEmp2 = Math.floor(
          (emp2.baseDamage || 0) +
          this._effectiveAP(attacker) * (emp2.apRatio || 0) +
          (attacker.shield || 0) * (emp2.shieldRatio || 0)
        );
        empMagicalDmg2 = this._reduceDmg(rawEmp2, 'magical', targetHero, 0, 0);
      } else {
        const bonus = this._reduceDmg(
          Math.floor(attacker.ad * (emp2.adRatio || 0) + this._effectiveAP(attacker) * (emp2.apRatio || 0) + (emp2.baseDamage || 0) + (emp2.sinysRageDmg || 0)),
          'physical', targetHero, armorPen2, 0, armorPenPct2
        );
        dmg += bonus;
        // Sinys — Découpe enragée : soin 25% des dégâts bonus
        if (emp2.sinysHeal && bonus > 0) {
          const _sHeal = Math.floor(bonus * 0.25);
          attacker.currentHP = Math.min(attacker.maxHP, attacker.currentHP + _sHeal);
          this.addLog(`${attacker.name} — Découpe enragée : +${_sHeal} HP`);
        }
      }
      // Hornet W — Pourfandage aiguisé : cible marquée par Lance Soyeuse → bonus + vol de PM (après le coup)
      if (emp2.hornetW && (attacker.hornetHarpoonedTargets?.[targetHero.instanceId] || 0) > this.globalTurn) {
        _hornetWMarked = true;
      }
      attacker.empoweredAttack = null;
    }
    // Famille Lame Bleue : passifs d'attaque renforcée 1 fois par tour (1.6.0)
    const bladeOk2 = this._bladeProc(attacker, hadSpellBonus);
    // Passif Lame Bleue : +1,2×AD de base sur attaque renforcée (1.7.0, avant 1,5×AD)
    const hasBlade2 = bladeOk2 === 'blue_blade';
    if (hasBlade2) {
      dmg += this._reduceDmg(Math.floor(this._baseAD(attacker) * 1.2), 'physical', targetHero, armorPen2, 0, armorPenPct2);
    }
    const hasMagicSword2 = hadSpellBonus && attacker.items.includes('magic_sword');
    const tag2 = [isCrit2 || _angeCrit ? 'CRITIQUE' : null, wasEmpowered ? 'renforcé' : null, bonusFlat2 > 0 ? 'Petit Bond' : null, hasBlade2 ? 'Lame Bleue' : null, hasMagicSword2 ? 'Épée Magique' : null, armorPen2 > 0 ? 'Nargoth' : null].filter(Boolean).join(', ');
    const _shownDmg = _splash ? Math.floor(dmg * 0.6) : dmg;   // Arc Multiple : coup à 60 %
    if (beam) this.addLog(`${attacker.name} → ${beam.name} → ${targetHero.name} — ${_shownDmg} dégâts physiques${tag2 ? ` (${tag2})` : ''}`);
    else this.addLog(`${attacker.name} attaque ${targetHero.name} — ${dmg} dégâts physiques${tag2 ? ` (${tag2})` : ''}`);
    this._applyDamage(targetHero, dmg, attacker, 'physical', rawBase2);
    // Lance de l'Ange : soin de 90 % (45 % à distance) des dégâts du coup + 4 % des HP manquants, CD 4 tours
    if (_angeReady) {
      attacker.angeLanceCdTurn = this.globalTurn + 4;
      const _angeHeal = this._itemHeal(attacker, Math.floor(dmg * (attacker.po > 1 ? 0.45 : 0.9) + (attacker.maxHP - attacker.currentHP) * 0.04));
      this.addLog(`${attacker.name} — Lance de l'Ange : +${_angeHeal} HP`);
    }
    if (_hornetWMarked && targetHero.isAlive) {
      const bonusDmg = Math.floor(15 + attacker.ad * 0.8);
      this._applyDamage(targetHero, bonusDmg, attacker, 'physical');
      this.movementLeft += 1;
      targetHero.movementLeft = Math.max(0, (targetHero.movementLeft || 0) - 1);
      this.addLog(`${attacker.name} — Pourfandage: +${bonusDmg} dégâts, vol 1 PM`);
    }
    // Passif Arc Perforant des Anges : 0–30% bonus selon HP max cible (0% à 1000, 30% à 4000)
    if (attacker.items.includes('arc_perforant_anges') && targetHero.isAlive) {
      const _apaBonusPct2 = Math.min(30, Math.max(0, (targetHero.maxHP - 1000) / 3000 * 30)) / 100;
      if (_apaBonusPct2 > 0) {
        const _apaBonusDmg2 = this._reduceDmg(Math.floor(dmg * _apaBonusPct2), 'physical', targetHero, armorPen2, 0, armorPenPct2);
        if (_apaBonusDmg2 > 0) { this._applyDamage(targetHero, _apaBonusDmg2, attacker, 'physical'); this.addLog(`${attacker.name} — Arc des Anges : +${_apaBonusDmg2} dégâts (${Math.round(_apaBonusPct2 * 100)}%)`); }
      }
    }
    if (empMagicalDmg2 > 0 && targetHero.isAlive) {
      this._applyDamage(targetHero, empMagicalDmg2, attacker, 'magical');
      this.addLog(`${attacker.name} — Rock and Roll : +${empMagicalDmg2} dégâts magiques${hasBlade2 ? ' (Lame Bleue)' : ''}`);
    }
    // Passif Sylvia — bonus AA d'arbre : +0,4 AP dégâts magiques
    if (attacker.passive === 'sylvia_passive' && attacker.sylviaAABonusActive && targetHero.isAlive) {
      const _sylvAABonus = Math.floor(0.4 * this._effectiveAP(attacker));
      if (_sylvAABonus > 0) {
        const _sylvAADmg = this._reduceDmg(_sylvAABonus, 'magical', targetHero);
        if (_sylvAADmg > 0) { this._applyDamage(targetHero, _sylvAADmg, attacker, 'magical'); this.addLog(`${attacker.name} — Arbre : +${_sylvAADmg} dégâts magiques`); }
      }
    }
    this._applyHemorrhage(attacker, targetHero);
    // Passif Gelure (Gantelet Refroidissant) : slow + zone si attaque boostée
    if (bladeOk2 === 'gantelet_refroidissant' && targetHero.isAlive) {
      this._applyGelure(attacker, targetHero, dmg + empMagicalDmg2);
    }
    // Épée de l'Ange (1.7.0) : +1,2 % du mana max en dégâts physiques (avant 5 %)
    if (attacker.items.includes('epee_ange') && targetHero.isAlive) {
      const manaDmg = this._reduceDmg(Math.floor(attacker.maxMana * 0.012), 'physical', targetHero, armorPen2);
      if (manaDmg > 0) { this._applyDamage(targetHero, manaDmg, attacker, 'physical'); this.addLog(`${attacker.name} — Épée de l'Ange : −${manaDmg} HP`); }
    }
    // Passif Lame Électrique : 80 dégâts magiques en chaîne quand l'énergie atteint 100 %
    if (_elecFire && targetHero.position) {
      this._applyLameElectrique(attacker, targetHero);
    }
    // Canon de Feu : attaque chargée → +40 dégâts magiques
    if (_canonShot && targetHero.isAlive) this._canonHit(attacker, targetHero);
    if (_ambush && targetHero.isAlive) this._nargothAmbush(attacker, targetHero);
    // Passif Gros Calibre (Stank) : splash 50% aux ennemis adjacents à la cible
    if (!_splash && attacker.passive === 'gros_calibre' && targetHero.position) {
      this._getEnemies(attacker.playerIdx)
        .filter(e => e !== targetHero && e.isAlive && e.position && this._chebyshev(targetHero.position, e.position) <= 4)
        .forEach(e => {
          const splashDmg = this._reduceDmg(Math.floor(rawBase2 * 0.5), 'physical', e, armorPen2, 0, armorPenPct2);
          this._applyDamage(e, splashDmg, attacker);
          this.addLog(`${attacker.name} — Passif : Gros Calibre → ${e.name}: −${splashDmg} HP (splash 50%)`);
          // (2026-12-06, demande utilisateur) le splash n'applique plus les effets d'objets à l'impact
          // (Arc des Anges, Épée de l'Ange, Lame du Diable, Poignard de Dieu) ;
          // il garde le critique (inclus dans rawBase2).
        });
    }
    // Passif Trinité Sacrée : +3×AD de base dégâts physiques sur attaque renforcée (1.6.0)
    if (bladeOk2 === 'holy_trinity' && targetHero.isAlive) {
      const _htDmg2 = this._reduceDmg(Math.floor(this._baseAD(attacker) * 3), 'physical', targetHero, armorPen2, 0, armorPenPct2);
      if (_htDmg2 > 0) { this._applyDamage(targetHero, _htDmg2, attacker, 'physical'); this.addLog(`${attacker.name} — Trinité Sacrée : +${_htDmg2} dégâts physiques`); }
    }
    // Passif Gantelet Refroidissant : +3×Armure% + 2×AD de base dégâts magiques sur attaque renforcée (1.6.0)
    if (bladeOk2 === 'gantelet_refroidissant' && targetHero.isAlive) {
      const _ganArmor2 = attacker.armor;
      const _ganDmg2 = this._reduceDmg(Math.floor(_ganArmor2 * 3 + this._baseAD(attacker) * 2), 'magical', targetHero);
      if (_ganDmg2 > 0) { this._applyDamage(targetHero, _ganDmg2, attacker, 'magical'); this.addLog(`${attacker.name} — Gantelet Refroidissant : +${_ganDmg2} dégâts magiques`); }
    }
    // Passif Épée Magique : +0,75×AP dégâts magiques sur attaque renforcée
    if (hasMagicSword2 && targetHero.isAlive) {
      const _msDmg2 = this._reduceDmg(Math.floor(this._effectiveAP(attacker) * 0.75), 'magical', targetHero);
      if (_msDmg2 > 0) { this._applyDamage(targetHero, _msDmg2, attacker, 'magical'); this.addLog(`${attacker.name} — Épée Magique : +${_msDmg2} dégâts magiques`); }
    }
    // Passif Faux Bleue du Mal : +3×AD de base dégâts physiques sur attaque améliorée (1.6.0 ; mana : _onHitPerAttack)
    if (bladeOk2 === 'faux_bleue_du_mal' && targetHero.isAlive) {
      const _fbBonus2 = this._reduceDmg(Math.floor(this._baseAD(attacker) * 3), 'physical', targetHero, armorPen2, 0, armorPenPct2);
      if (_fbBonus2 > 0) {
        this._applyDamage(targetHero, _fbBonus2, attacker, 'physical');
        this.addLog(`${attacker.name} — Faux Bleue : +${_fbBonus2} dégâts physiques`);
      }
    }
    // Passif Dague du Soldat : bouclier +25 par attaque de base (toutes distances)
    if (!_splash && attacker.items.includes('soldier_dagger')) {
      attacker.daggerShield = (attacker.daggerShield || 0) + 25;
      this.addLog(`${attacker.name} — Passif Dague : bouclier +25`);
    }
    const doubleOnHit = attacker.items.includes('epee_double_feu');
    const _onHitPasses = doubleOnHit ? 2 : 1;
    // Passif Lame du Diable : % des HP max de la cible (voir _diablePct)
    const _diablePct2 = this._diablePct(attacker.po <= 1, attacker, targetHero);
    for (let _h = 0; _h < _onHitPasses; _h++) {
      if (!attacker.items.includes('lame_du_diable') || !targetHero.isAlive) break;
      const diableDmg = this._reduceDmg(Math.floor(targetHero.maxHP * _diablePct2), 'magical', targetHero);
      this._applyDamage(targetHero, diableDmg, attacker, 'magical');
      this.addLog(`${attacker.name} — Lame du Diable : −${diableDmg} dégâts magiques`);
    }
    // Passif Poignard de Dieu : 0.35×AP dégâts magiques bonus
    for (let _h = 0; _h < _onHitPasses; _h++) {
      if (!attacker.items.includes('poignard_de_dieu') || !targetHero.isAlive) break;
      const pdgRaw = Math.floor(15 + 0.15 * this._effectiveAP(attacker));   // 1.7.0 : avant 0,35×AP
      const pdgDmg = this._reduceDmg(pdgRaw, 'magical', targetHero);
      if (pdgDmg > 0) { this._applyDamage(targetHero, pdgDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Poignard de Dieu : −${pdgDmg} dégâts magiques`); }
    }
    // Enchanteur Rouge (1.7.0) : +20 dégâts magiques par attaque de base pendant le bonus
    if ((attacker.enchanteurUntil || 0) > this.globalTurn && targetHero.isAlive) this._enchanteurHit(attacker, targetHero);
    // Lame Hachoir (1.7.0) : +30 dégâts magiques par attaque de base
    for (let _h = 0; _h < _onHitPasses; _h++) {
      if (!attacker.items.includes('lame_hachoir') || !targetHero.isAlive) break;
      const lhDmg = this._reduceDmg(30, 'magical', targetHero);
      if (lhDmg > 0) { this._applyDamage(targetHero, lhDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Lame Hachoir : −${lhDmg} dégâts magiques`); }
    }
    // Passif Salena : 0.3×AP dégâts magiques bonus
    for (let _h = 0; _h < _onHitPasses; _h++) {
      if (attacker.passive !== 'salena_passive' || !targetHero.isAlive) break;
      const salRaw = Math.floor(20 + 0.3 * this._effectiveAP(attacker));   // 1.6.0 : 20 + 0,3 AP
      const salDmg = this._reduceDmg(salRaw, 'magical', targetHero);
      if (salDmg > 0) { this._applyDamage(targetHero, salDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Passif : −${salDmg} dégâts magiques`); }
    }
    // Découpage : 2%+0.035×AP HP max cible en dégâts bruts
    if (attacker.decoupageActive && targetHero.isAlive) {
      const decRaw = Math.floor(0.02 * targetHero.maxHP + 0.035 * this._effectiveAP(attacker));
      if (decRaw > 0) { this._applyDamage(targetHero, decRaw, attacker, 'raw'); this.addLog(`${attacker.name} — Découpage : −${decRaw} dégâts bruts`); }
    }
    // Passif Marteau du Marcheur Blanc / Trinité Sacrée / Lame de Nargoth / Couperet du Démon : +1 PM (1 fois par tour, sauf avec Épée Double de Feu)
    if (attacker.items.some(id => ['white_walker_hammer', 'holy_trinity', 'couperet_du_demon'].includes(id))
        && !attacker._walkerPMUsedThisTurn) {
      this.movementLeft = Math.min(attacker.pm, this.movementLeft + 1);
      attacker._walkerPMUsedThisTurn = true;
      this.addLog(`${attacker.name} — Passif : +1 PM`);
    }
    // Passif Cupidon : tracker les ennemis attaqués pour le passif Amour fou
    if (attacker.passive === 'cupidon_passive' && targetHero) {
      attacker.cupidonAttackedThisTurn.add(targetHero.instanceId);
    }

    // Passif Quackshot : Marque du Chasseur
    if (!_splash && attacker.passive === 'quackshot_passive' && targetHero) {
      // Si change de cible, retirer les charges de l'ancienne cible
      if (attacker.quackshotCurrentTarget && attacker.quackshotCurrentTarget !== targetHero.instanceId) {
        delete attacker.quackshotCharges[attacker.quackshotCurrentTarget];
        this.addLog(`${attacker.name} — Marque retirée de l'ancienne cible`);
      }
      // Ajouter une charge à la cible (2 si Épée de Double Feu)
      const _quackCharges2 = doubleOnHit ? 2 : 1;
      attacker.quackshotCharges[targetHero.instanceId] = (attacker.quackshotCharges[targetHero.instanceId] || 0) + _quackCharges2;
      attacker.quackshotCurrentTarget = targetHero.instanceId;
      this.addLog(`${attacker.name} → ${targetHero.name} — Marque: +${_quackCharges2} charge(s) (total: ${attacker.quackshotCharges[targetHero.instanceId]})`);
    }

    if (!_splash) this._onHitPerAttack(attacker);
    // Passif Cœur de Titane : +3% HP max + 2% dégâts physiques par ennemi attaqué (max 1 fois/tour/ennemi)
    if (!_splash && attacker.items.includes('coeur_de_titane') && !(attacker._titanHeartThisTurn || new Set()).has(targetHero.instanceId)) {
      if (!attacker._titanHeartThisTurn) attacker._titanHeartThisTurn = new Set();
      attacker._titanHeartThisTurn.add(targetHero.instanceId);
      const gain = Math.floor(attacker.maxHP * 0.03);
      attacker.maxHP += gain; attacker.currentHP += gain;
      const titanDmg = this._reduceDmg(Math.floor(attacker.maxHP * 0.02), 'physical', targetHero);
      if (titanDmg > 0) this._applyDamage(targetHero, titanDmg, attacker, 'physical');
      this.addLog(`${attacker.name} — Cœur de Titane : +${gain} HP max, −${titanDmg} dégâts physiques`);
    }
    // Passif Épée de Mana : +manaOnAutoAttack Mana max par attaque de base (plafonné)
    if (!_splash && attacker.manaOnAutoAttack > 0 && attacker.manaOnSpellGained < attacker.manaOnSpellMax) {
      const aaGain = Math.min(attacker.manaOnAutoAttack, attacker.manaOnSpellMax - attacker.manaOnSpellGained);
      attacker.maxMana += aaGain;
      attacker.manaOnSpellGained += aaGain;
      this.addLog(`${attacker.name} — Épée de Mana : +${aaGain} Mana max`);
      if (attacker.manaOnSpellGained >= attacker.manaOnSpellMax && attacker.items.includes('epee_de_mana'))
        this._transformItem(attacker, 'epee_de_mana', 'epee_ange');
    }
    // Passif Ceinture Propulsée : +0,1×AP dégâts magiques si dash ce tour
    if (attacker.ceinturePropulseeThisTurn && targetHero.isAlive) {
      const _cpDmg = this._reduceDmg(Math.floor(0.1 * this._effectiveAP(attacker)), 'magical', targetHero);
      if (_cpDmg > 0) { this._applyDamage(targetHero, _cpDmg, attacker, 'magical'); this.addLog(`${attacker.name} — Ceinture Propulsée : +${_cpDmg} dégâts magiques`); }
    }
    // Passif Soif de vie (Hydre de Poséidon) : 1ère AA → 3% HP max physiques zone Manhattan ≤4
    if (!_splash && attacker.items.includes('hydre_de_poseidon')) this._hydreSplash(attacker, targetHero, targetHeroDeathPosition);
    // Hache de Guerre / Lance du Héros / Fouet Tranchant (1.7.0) : 1re attaque de base du tour
    if (!beam && this.autoAttacksUsed === 0) this._firstAttackProcs(attacker, targetHero, targetHeroDeathPosition);
    // ── Hooks Runes (auto-attaque — cible unique) ──────────
    if (!_splash && attacker.runeId) {
      attacker._r2AaThisTurn = true;
      const _rTgt = targetHero;
      if (_rTgt && _rTgt.isAlive) {
        // Rune 1 — Attaque Rapide
        if (attacker.runeId === 'attaque_rapide') this._attaqueRapideHit(attacker, _rTgt);
        // Rune 3 — Pied Léger
        if (attacker.runeId === 'pied_leger' && !(attacker.runeCd > 0)) {
          const _r3H = Math.floor((100 + 0.4 * attacker.ad + 0.4 * this._effectiveAP(attacker)) * (attacker.hemorrhageTurns > 0 ? 0.5 : 1) * (1 + (attacker.healEfficiency || 0) / 100));
          attacker.currentHP = Math.min(attacker.maxHP, attacker.currentHP + _r3H);
          this.movementLeft += 1;
          this.addLog(`${attacker.name} — Pied Léger : +${_r3H} HP, +1 PM`);
          attacker.runeCd = 4;
        }
        // Rune 7 — Épées en Cercle
        if (attacker.runeId === 'epees_en_cercle') this._epeesEnCercle(attacker, _rTgt);
        // Rune 12 — Poing de Destinée : 1ère AA du tour (1,5 % / +35 mêlée comme la description ;
        // ce chemin gardait 2 % / +50 — corrigé en 1.6.0)
        if (attacker.runeId === 'poing_de_destinee' && !attacker._r12FirstAaDone) {
          attacker._r12FirstAaDone = true;
          const _r12Dmg = Math.floor(attacker.maxHP * 0.015);
          this._applyDamage(_rTgt, _r12Dmg, attacker, 'physical');
          attacker.currentHP = Math.min(attacker.maxHP, attacker.currentHP + _r12Dmg);
          const _r12Gain = attacker.po <= 1 ? 35 : 20;
          attacker.maxHP += _r12Gain; attacker.currentHP += _r12Gain;
          this.addLog(`${attacker.name} — Poing de Destinée : −${_r12Dmg} HP phys, +${_r12Dmg} HP, +${_r12Gain} HP max`);
        }
      }
    }
    if (beam) return true;   // Laser Beam : compteurs gérés par castSpell
    if (attacker._skjerPassiveFired) { attacker._skjerPassiveFired = undefined; /* (au lieu de delete : garde l'objet héros en mode rapide V8) */ } else { this.autoAttacksUsed++; }
    this._onysAddRage(attacker, 10);   // Onys (1.7.0) : +10 Rage par attaque de base
    this.actionsUsed++;
    this.canBuy = false;
    this._checkGameOver();
    return true;
  }

  // Multiplicateur des coups critiques d'attaque de base (1.5.1) : ×3 (×3,9 avec Lame d'Infini
  // depuis la 1.7.0, avant ×6). Le bonus du passif de Faëna s'ajoute par-dessus.
  _aaCritMult(hero) {
    return (hero.items.includes('lame_d_infini') ? 3.9 : 3) + this._faenaCritBonus(hero);
  }

  // Passif de Faëna : +10 % de dégâts critiques par tranche de 10 AD (8 % avant la 1.5.1)
  _faenaCritBonus(hero) {
    return hero.passive === 'faena_passive' ? Math.floor(hero.ad / 10) * 10 / 100 : 0;
  }

  // AD de base du héros (sa fiche, sans objets ni bonus) — ratios « AD de base » des objets
  _baseAD(hero) {
    return HERO_TYPES[hero.id]?.ad ?? hero.ad;
  }

  // Pénétration fixe (« ignore X % » de l'armure / de la RM, peut rendre la résistance négative).
  // Une seule table pour toutes les attaques et tous les sorts (1.6.0 ; avant, Flèches de douleur
  // de Faëna gardait d'anciennes valeurs et oubliait le Révolver d'Or).
  _armorPenFlat(hero) {
    let pen = 0;
    for (const id of hero.items) pen += ARMOR_PEN_FLAT[id] || 0;
    return pen;
  }
  _mrPenFlat(hero) {
    let pen = 0;
    for (const id of hero.items) pen += MR_PEN_FLAT[id] || 0;
    return pen;
  }

  // Passif UNIQUE « Lame Enchantée » (famille Lame Bleue) : se déclenche une fois par tour sur une
  // attaque renforcée. Depuis la 1.7.0 les objets ne se cumulent plus : renvoie l'identifiant du
  // seul objet qui s'applique (le premier de BLUE_BLADE_PRIORITY), ou null (et réserve le
  // déclenchement du tour).
  _bladeProc(attacker, hadSpellBonus) {
    if (!hadSpellBonus) return null;
    const id = BLUE_BLADE_PRIORITY.find(i => attacker.items.includes(i));
    if (!id || attacker._bladeProcTurn === this._turnId()) return null;
    attacker._bladeProcTurn = this._turnId();
    return id;
  }
  // Rune Épées en Cercle (1.6.0) : les 3 premières attaques de base du tour infligent 2 % des HP
  // max de la cible en dégâts physiques supplémentaires si elle a au moins 500 HP max de plus que
  // l'attaquant. Sans recharge. (Avant : +20 bruts après la 1re AA sur une cible, CD 2.)
  _epeesEnCercle(attacker, target) {
    if (attacker._r7TurnId !== this._turnId()) { attacker._r7TurnId = this._turnId(); attacker._r7Count = 0; }
    if (attacker._r7Count >= 3) return;
    attacker._r7Count++;
    if (!target.isAlive || target.maxHP < attacker.maxHP + 500) return;
    const dmg = this._reduceDmg(Math.floor(target.maxHP * 0.02), 'physical', target,
      this._armorPenFlat(attacker), 0, (attacker.items.includes('arc_perforant_anges') || attacker.items.includes('arc_des_morts')) ? 35 : attacker.items.includes('arc_percant') ? 20 : 0);
    if (dmg <= 0) return;
    this._applyDamage(target, dmg, attacker, 'physical');
    this.addLog(`${attacker.name} — Épées en Cercle : −${dmg} dégâts physiques`);
  }

  // Nombre de lancers autorisés par tour. Zaler Q (1.6.0) : 2 si la recharge, réduite par les
  // objets, tombe sous 1 (recharge 3 − réduction < 1) — la recharge (minimum 1) part après le 2e.
  spellMaxUses(hero, spell) {
    if (spell.id === 'zaler_q') {
      const livre = hero.items.filter(id => id === 'livre_incantations').length;
      const red = (hero.cdReduction || 0) - Math.max(0, livre - 1);
      return spell.cooldown - red < 1 ? 2 : 1;
    }
    return spell.maxUsesPerTurn || 1;
  }

  // Identifiant du tour de héros en cours (tour global + rang du héros dans ce tour)
  _turnId() { return this.globalTurn * 10 + this.heroTurnIndex; }

  // ── Zaler ────────────────────────────────────────────────────
  // Cases de la zone magnétique : ZALER_ZONE_SIZE × ZALER_ZONE_SIZE (6×6) à partir du coin (x0, y0).
  _inZalerZone(z, pos) {
    return !!z && !!pos && pos.x >= z.x0 && pos.x < z.x0 + ZALER_ZONE_SIZE && pos.y >= z.y0 && pos.y < z.y0 + ZALER_ZONE_SIZE;
  }

  // Zaler Q — Laser Beam : coup sur la première cible, puis sur chaque autre ennemi présent dans
  // la zone magnétique (où que soit la première cible — choix utilisateur). Passif : la recharge
  // RESTANTE de Magnetic Zone baisse de 1 par Q qui touche (pas par cible).
  _zalerBeam(caster, spell, first) {
    const beam = { raw: Math.floor(spell.baseDamage + caster.ad * spell.adRatio), name: spell.name };
    const z = caster.zalerZone;
    const others = z ? this._getEnemies(caster.playerIdx).filter(e => e !== first && this._inZalerZone(z, e.position)) : [];
    this._autoAttackCore(first, beam);
    if (others.length) this.addLog(`${caster.name} — Magnetic Zone : le rayon touche aussi ${others.map(e => e.name).join(', ')}`);
    for (const e of others) if (e.isAlive && e.position) this._autoAttackCore(e, beam);
    if ((caster.cooldowns.zaler_r || 0) > 0) {
      caster.cooldowns.zaler_r--;
      this.addLog(`${caster.name} — Passif : recharge de Magnetic Zone −1 (${caster.cooldowns.zaler_r})`);
    }
  }

  // ── Nova ─────────────────────────────────────────────────────
  // Tout l'état est sur le héros (clone, hash et partie en ligne automatiques) ; les effets
  // disparaissent avec Nova (seuls les Nova vivants comptent).
  _novaHeroes() {
    const out = [];
    for (const p of this.players) for (const h of p.heroes) if (h.isAlive && h.passive === 'nova_passive') out.push(h);
    return out;
  }

  // Portails au départ : deux cases libres distinctes tirées au hasard à ≤ 10 cases du spawn
  _novaPlacePortals(nova) {
    const s = nova.position;
    const cands = [];
    for (let x = 0; x < MAP_SIZE; x++) for (let y = 0; y < MAP_SIZE; y++) {
      if (isWall(x, y) || this.getHeroAt(x, y)) continue;
      if (Math.abs(x - s.x) + Math.abs(y - s.y) <= NOVA_PORTAL_SPAWN_DIST) cands.push({ x, y });
    }
    const red = cands.splice(Math.floor(this.rng.next() * cands.length), 1)[0];
    const blue = cands[Math.floor(this.rng.next() * cands.length)];
    nova.novaPortals = { red, blue };
  }

  // Lane d'une case : zone à gold (N/C/S) ou zone de soin de cette lane ; null ailleurs
  _novaLaneAt(pos) {
    if (!pos) return null;
    const z = ZONES.find(zz => inZone(zz, pos));
    if (z) return z.id;
    const hz = healZoneAt(pos);
    return hz ? hz.zoneId : null;
  }

  // Cases d'une lane : zone à gold + zones de soin des deux camps
  _novaLaneCells(zoneId) {
    const z = ZONES.find(zz => zz.id === zoneId);
    return [...(z ? z.cells : []), ...HEAL_ZONES.filter(h => h.zoneId === zoneId).flatMap(h => h.cells)];
  }

  _novaLaneDisabled(zoneId) {
    return !!zoneId && this._novaHeroes().some(n => n.novaUlt && n.novaUlt.zoneId === zoneId);
  }

  // La cible subit-elle l'amplification magique de l'Éclipse (ennemie d'un Nova dont l'ultime
  // couvre la lane où elle se trouve) ?
  _novaMagicAmp(target) {
    if (!target?.position) return false;
    let lane;
    for (const n of this._novaHeroes()) {
      if (!n.novaUlt || n.playerIdx === target.playerIdx) continue;
      if ((lane ??= this._novaLaneAt(target.position)) === n.novaUlt.zoneId) return true;
    }
    return false;
  }

  // Case (x, y) bloquée par un Mur Astral ennemi pour un héros de l'équipe playerIdx ?
  _novaWallBlocks(x, y, playerIdx) {
    for (const p of this.players) for (const n of p.heroes) {
      if (!n.isAlive || n.playerIdx === playerIdx || !n.novaWalls?.length) continue;
      for (const w of n.novaWalls) for (const c of w.cells) if (c.x === x && c.y === y) return true;
    }
    return false;
  }

  // Case infranchissable pour `who` (héros, loup… : tout objet avec playerIdx) : hors carte, vrai
  // mur, ou Mur Astral d'un Nova adverse. Sert aux sorts qui déplacent, font atterrir, ou
  // avancent en ligne jusqu'au premier mur. Sans `who` : vrais murs seulement.
  _wallFor(x, y, who) {
    if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE || isWall(x, y)) return true;
    return !!who && this._novaWallBlocks(x, y, who.playerIdx);
  }

  // Recherche de chemin : les Murs Astraux ennemis de `hero` deviennent infranchissables
  _markNovaWalls(hero) {
    if (!hero) return;
    for (const p of this.players) for (const n of p.heroes) {
      if (!n.isAlive || n.playerIdx === hero.playerIdx || !n.novaWalls?.length) continue;
      for (const w of n.novaWalls) for (const c of w.cells) _block[c.y * MAP_SIZE + c.x] = 2;
    }
  }

  // Cases du Mur Astral visé en (tx, ty) : 3 cases perpendiculaires à la direction du lancer
  _novaWallCells(caster, tx, ty, width) {
    const dx = tx - caster.position.x, dy = ty - caster.position.y;
    const perpDx = dy !== 0 ? 1 : 0, perpDy = dx !== 0 ? 1 : 0;
    const half = Math.floor(width / 2), cells = [];
    for (let off = -half; off <= half; off++) {
      const wx = tx + perpDx * off, wy = ty + perpDy * off;
      if (wx >= 0 && wx < MAP_SIZE && wy >= 0 && wy < MAP_SIZE && !isWall(wx, wy)) cells.push({ x: wx, y: wy });
    }
    return cells;
  }

  // Q : couleur du portail déplacé ce tour (tour global impair → bleu, pair → rouge)
  novaQColor() { return this.globalTurn % 2 === 1 ? 'blue' : 'red'; }

  // Portail (de n'importe quel Nova vivant) sur la case : { nova, color } ou null
  _novaPortalAt(x, y) {
    for (const n of this._novaHeroes()) {
      const P = n.novaPortals;
      if (!P) continue;
      if (P.red.x === x && P.red.y === y) return { nova: n, color: 'red' };
      if (P.blue.x === x && P.blue.y === y) return { nova: n, color: 'blue' };
    }
    return null;
  }

  // Un héros (allié comme ennemi) qui arrive sur le portail BLEU est transporté sur le rouge, s'il
  // est libre. Sens unique depuis 1.6.3 : arriver sur le rouge ne fait rien.
  _novaCheckPortal(hero) {
    if (this._novaTeleporting) return;
    const at = this._novaPortalAt(hero.position.x, hero.position.y);
    if (!at || at.color !== 'blue') return;
    const dest = at.nova.novaPortals.red;
    const occupant = this.getHeroAt(dest.x, dest.y);
    if (occupant) { this.addLog(`${hero.name} — portail de ${at.nova.name} : sortie occupée`); return; }
    hero.position = { x: dest.x, y: dest.y };
    this.addLog(`${hero.name} emprunte un portail de ${at.nova.name} → (${dest.x},${dest.y})`);
    this._novaTeleporting = true;
    try {
      if (hero.roleId === 'roam') this._checkBrownCollection(hero);
      this._checkPibotBattery(hero);
      this._checkSylviaTree(hero);
      this._checkTrap(hero);
      if (hero.isAlive) this._checkBombZone(hero);
    } finally {
      this._novaTeleporting = false;
    }
  }

  // Début du tour de chaque héros : portail rouge (≤ 3 cases) → 80 + 0,6 AP de Nova en dégâts magiques
  // à un ennemi / en soin à un allié ; portail bleu → −2 PM à un ennemi à ≤ 3 cases, +2 PM à un
  // allié à ≤ 5 cases, pour ce tour.
  _novaPortalTurnStart(hero) {
    if (!hero.position) return;
    for (const n of this._novaHeroes()) {
      const P = n.novaPortals;
      if (!P || !hero.isAlive) continue;
      const ally = n.playerIdx === hero.playerIdx;
      if (this._manhattan(hero.position, P.red) <= NOVA_RED_RANGE) {
        const amount = Math.floor(NOVA_PORTAL_BASE + this._effectiveAP(n) * NOVA_PORTAL_AP_RATIO);
        if (ally) {
          const healFactor = hero.hemorrhageTurns > 0 ? 0.5 : 1;
          const heal = Math.min(hero.maxHP - hero.currentHP, Math.floor(amount * healFactor * (1 + (hero.healEfficiency || 0) / 100)));
          if (heal > 0) {
            hero.currentHP += heal;
            this.stats.addHeal(n.id, heal);
            this.addLog(`${hero.name} — portail rouge de ${n.name} : +${heal} HP`);
          }
        } else if (amount > 0) {
          const dmg = this._reduceDmg(amount, 'magical', hero);
          this._applyDamage(hero, dmg, n, 'magical');
          this.addLog(`${hero.name} — portail rouge de ${n.name} : −${dmg} dégâts magiques`);
        }
      }
      if (!hero.isAlive) return;
      const dBlue = this._manhattan(hero.position, P.blue);
      if (ally && dBlue <= NOVA_PORTAL_RANGE) {
        this.movementLeft += NOVA_PORTAL_PM;
        this.addLog(`${hero.name} — portail bleu de ${n.name} : +${NOVA_PORTAL_PM} PM ce tour`);
      } else if (!ally && dBlue <= NOVA_BLUE_SLOW_RANGE) {
        this.movementLeft = Math.max(0, this.movementLeft - NOVA_PORTAL_PM);
        this.addLog(`${hero.name} — portail bleu de ${n.name} : ralenti (−${NOVA_PORTAL_PM} PM ce tour)`);
      }
    }
  }

  // ── Aegis ────────────────────────────────────────────────────
  // Cône du bouclier : à d cases devant Aegis (dans la direction aegisDir), 2d − 1 cases de large
  // (1-3-5-7-9…), portée illimitée. La case d'Aegis et les cases à côté de lui n'en font pas partie.
  _aegisCovers(aegis, src) {
    const d = aegis.aegisDir;
    if (!d || !aegis.position) return false;
    const rx = src.x - aegis.position.x, ry = src.y - aegis.position.y;
    const fwd = rx * d.dx + ry * d.dy;          // distance devant
    const lat = rx * d.dy - ry * d.dx;          // décalage sur le côté
    return fwd >= 1 && Math.abs(lat) <= fwd - 1;
  }

  // Impact : un mur (vrai mur ou Mur Astral ennemi) sur la case visée ou entre Aegis et elle ?
  // Les héros ne bloquent pas.
  _aegisImpactBlocked(caster, tx, ty) {
    const dx = Math.sign(tx - caster.position.x), dy = Math.sign(ty - caster.position.y);
    const n = Math.abs(tx - caster.position.x) + Math.abs(ty - caster.position.y);
    for (let k = 1; k <= n; k++) {
      const x = caster.position.x + dx * k, y = caster.position.y + dy * k;
      if (isWall(x, y) || this._novaWallBlocks(x, y, caster.playerIdx)) return true;
    }
    return false;
  }

  // Impact : case visée (étourdie) + les 8 cases autour + `lineBehind` cases en ligne derrière ce
  // carré (dans la direction du lancer, arrêtée par un mur). Murs exclus.
  _aegisImpactCells(caster, tx, ty, lineBehind = 5) {
    const dx = Math.sign(tx - caster.position.x), dy = Math.sign(ty - caster.position.y);
    const side = [];
    const ok = (x, y) => x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE && !isWall(x, y);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      if ((ox || oy) && ok(tx + ox, ty + oy)) side.push({ x: tx + ox, y: ty + oy });
    }
    for (let k = 2; k <= lineBehind + 1; k++) {
      const x = tx + dx * k, y = ty + dy * k;
      if (!ok(x, y)) break;
      side.push({ x, y });
    }
    return { center: { x: tx, y: ty }, side };
  }

  // Portée des attaques de base : PO + bonus du tour (Layia, Faëna) + Canon de Feu chargé (1.7.0)
  _aaPO(hero) {
    return hero.po + (hero.layiaBonusPOTurn || 0) + (hero.faenaBonusPOTurn || 0)
      + (hero.canonCharged && hero.items.includes('canon_de_feu') ? 2 : 0);
  }

  // Énergie d'objet (1.7.0) : +25 % par attaque de base ; renvoie true quand elle atteint 100 %
  // (elle repart alors de 0)
  _energyTick(hero, itemId, key) {
    if (!hero.items.includes(itemId)) return false;
    hero[key] = (hero[key] || 0) + 25;
    if (hero[key] < 100) return false;
    hero[key] = 0;
    return true;
  }

  getAttackTargets() {
    const hero = this.currentHero;
    if (!hero) return [];
    const effectivePO = this._aaPO(hero);
    return this._getEnemies(hero.playerIdx).filter(e =>
      this._manhattan(hero.position, e.position) <= effectivePO
    );
  }

  getAttackRangeCells() {
    const hero = this.currentHero;
    if (!hero?.position) return [];
    const effectivePO = this._aaPO(hero);
    const cells = [];
    for (let x = 0; x < MAP_SIZE; x++)
      for (let y = 0; y < MAP_SIZE; y++)
        if (!isWall(x, y) && this._manhattan(hero.position, { x, y }) <= effectivePO)
          cells.push({ x, y });
    return cells;
  }

  // ============================================================
  // SPELLS
  // ============================================================

  castSpell(spell, target) {
    const caster = this.currentHero;
    const snap = caster ? this._allySupportSnap(caster) : null;
    const ok = this._castSpellCore(spell, target);
    if (ok && snap) this._allySupportProcs(caster, snap);
    if (ok) this._voodooAutoStatue();
    return ok;
  }

  // Voodoo — Statue magique (patch 1.3) : se déclenche d'elle-même dès que l'allié le plus proche
  // de Voodoo (portée du sort) subit un contrôle (étourdissement, immobilisation, ralentissement,
  // mutisme) ; coûte son mana et part en recharge comme un lancer normal.
  _voodooAutoStatue() {
    if (this.phase !== 'playing') return;
    for (const p of this.players) for (const v of p.heroes) {
      if (!v.isAlive || !v.position || v.passive !== 'voodoo_passive') continue;
      const spell = v.spells.find(s => s.autoCast && s.nearestAllyCleanse);
      if (!spell || (v.cooldowns[spell.id] || 0) > 0 || v.currentMana < spell.manaCost) continue;
      const allies = this._getAllies(v.playerIdx).filter(a => a !== v && a.isAlive && a.position);
      if (!allies.length) continue;
      const nearest = allies.reduce((best, a) =>
        this._manhattan(v.position, a.position) < this._manhattan(v.position, best.position) ? a : best);
      if (this._manhattan(v.position, nearest.position) > spell.range) continue;
      const hasCC = (nearest.rootTurns || 0) > 0
        || (nearest.statusEffects || []).some(e => ['stun', 'slow', 'root', 'mute'].includes(e.type));
      if (!hasCC) continue;
      nearest.statusEffects    = [];
      nearest.hemorrhageTurns  = 0;
      nearest.maledictionTurns = 0;
      nearest.rootTurns        = 0;
      v.currentMana -= spell.manaCost;
      const _livreCount = v.items.filter(id => id === 'livre_incantations').length;
      const _cdRed = (v.cdReduction || 0) - Math.max(0, _livreCount - 1);
      v.cooldowns[spell.id] = Math.max(spell.cdMin ?? 1, spell.cooldown - _cdRed);
      this.addLog(`${v.name} → ${spell.name} → ${nearest.name}: tous les débuffs supprimés !`);
    }
  }

  _castSpellCore(spell, target) {
    const caster = this.currentHero;
    if (!caster) return false;
    if (spell.autoCast) { this.addLog(`${spell.name} se déclenche automatiquement`); return false; }

    const _usedCount = typeof this.spellsUsed[spell.id] === 'number' ? this.spellsUsed[spell.id] : (this.spellsUsed[spell.id] ? 999 : 0);
    if (_usedCount >= this.spellMaxUses(caster, spell)) { this.addLog(`${spell.name} déjà utilisé !`); return false; }
    // Hornet Q — Lance Soyeuse : peut être relancée immédiatement si une cible est marquée
    if (spell.id === 'hornet_q') {
      const targetHero = target?.hero;
      if (targetHero && (caster.hornetHarpoonedTargets[targetHero.instanceId] || 0) > this.globalTurn) {
        // Réactivation sur cible marquée - ignorer le CD
      } else if (caster.cooldowns[spell.id] > 0) {
        this.addLog(`${spell.name} en recharge (${caster.cooldowns[spell.id]})`); return false;
      }
    // Solo Rappel : réactivation autorisée même avec CD (retour au spawn)
    } else if (spell.id === 'solo_recall' && caster.soloRecallActive) {
      // Réactivation — pas de vérification de CD
    } else if (caster.cooldowns[spell.id] > 0) {
      this.addLog(`${spell.name} en recharge (${caster.cooldowns[spell.id]})`); return false;
    }
    const _effectiveManaCost = spell.manaCost;   // (1.7.0 : plus de réduction de coût — Sceptre et Épée de l'Ange)
    const _isRecallReactivation = spell.id === 'solo_recall' && caster.soloRecallActive;
    if (!_isRecallReactivation && caster.currentMana < _effectiveManaCost){ this.addLog('Pas assez de mana !'); return false; }
    if (this.actionsUsed >= MAX_ACTIONS)    { this.addLog('Limite d\'actions atteinte !');               return false; }
    if (caster.mutedThisTurn || (caster.statusEffects || []).some(e => e.type === 'mute')) {
      this.addLog(`${caster.name} est muet — sorts bloqués !`); return false;
    }
    const _dashTypes = ['stealth_dash','dash_to_enemy','dash_to_ally','dash_behind_enemy','swap_enemy','swap_ally','faena_w','pibot_w','fenino_q','fenino_w','velna_q','maahes_q','maahes_r','sylvia_q'];
    if ((caster.rootTurns || 0) > 0 && _dashTypes.includes(spell.targetType)) {
      this.addLog(`${caster.name} est immobilisé — dash bloqué !`); return false;
    }

    // Range check (malediction reduces effective range by 3, min 1)
    const _effectiveRange = spell.range > 0 ? Math.max(1, spell.range + (caster.bonusSpellRange || 0) - (caster.maledictionTurns > 0 ? 3 : 0)) : spell.range;
    const _isHornetQReactivation = spell.id === 'hornet_q' && target?.hero && (caster.hornetHarpoonedTargets[target.hero.instanceId] || 0) > this.globalTurn;
    if (!_isHornetQReactivation && spell.targetType !== 'self' && spell.targetType !== 'no_target' && spell.targetType !== 'line_zone' && spell.range > 0 && !spell.targetAll) {
      const tx = target?.x ?? target?.hero?.position?.x ?? caster.position.x;
      const ty = target?.y ?? target?.hero?.position?.y ?? caster.position.y;
      if (this._manhattan(caster.position, { x: tx, y: ty }) > _effectiveRange) {
        this.addLog('Hors de portée !'); return false;
      }
      if (spell.lineOnly) {
        const dx = Math.abs(tx - caster.position.x), dy = Math.abs(ty - caster.position.y);
        if (dx !== 0 && dy !== 0) { this.addLog('Ce sort ne peut être lancé qu\'en ligne droite !'); return false; }
      }
    }

    if (!_isRecallReactivation && spell.id !== 'solo_recall') {
      caster.currentMana -= _effectiveManaCost;
      this.stats.addManaSpent(caster.id, _effectiveManaCost);
    }

    // Passif Toucher Magique (casque_necrometien) — prêt à se déclencher pour ce sort
    // (valeur précédente gardée : un sort refusé ne doit pas armer le passif — correctif validé)
    const _prevToucherMagique = this._toucherMagiqueReady;
    this._toucherMagiqueReady = caster.items.includes('casque_necrometien');

    // Passif Decigeno : consomme les PM restants AVANT le sort (+15 % de dégâts par PM), pour que
    // le bonus s'applique déjà aux dégâts de ce sort (comme pour l'attaque de base). Annulé si le
    // sort est refusé. (Avant : appliqué après le sort, il ne servait qu'aux actions suivantes.)
    const _decigenoPm = caster.passive === 'decigeno_passive' ? this.movementLeft : 0;
    if (_decigenoPm > 0) {
      caster.decigenoDmgPct = (caster.decigenoDmgPct || 0) + 15 * _decigenoPm;
      this.movementLeft = 0;
    }

    let success = true;
    this._spellDmgContext = true;
    // 1.7.0 : ennemis touchés par des dégâts physiques de CE sort (Nuit du Fléau, Épée du Dragon)
    this._castPhysTargets = new Set();
    // (stats dynamiques remises en l'état si le sort est refusé : un refus ne change rien)
    const _dynSnap = DYN_STAT_KEYS.map(k => caster[k]);
    this._recalcDynamicStats(caster);
    // Passif d'Aegis : les coups portés à un Aegis pendant le sort sont mis de côté et appliqués à
    // la fin du sort, une fois les déplacements faits (dash, échange, poussée…) — c'est la position
    // d'arrivée du lanceur (et d'Aegis) qui décide si le bouclier bloque (demande de l'utilisateur)
    const _aegisPrevQueue = this._aegisDeferred;
    const _aegisQueue = this._aegisDeferred = [];

    switch (spell.targetType) {
      case 'enemy_hero': {
        const enemy = target?.hero;
        if (!enemy || enemy.playerIdx === caster.playerIdx) { success = false; break; }

        // Hornet Q — Lance Soyeuse : logique spéciale
        if (spell.id === 'hornet_q') {
          const hasActiveMarks = Object.values(caster.hornetHarpoonedTargets || {}).some(expiry => expiry > this.globalTurn);
          const targetIsMarked = (caster.hornetHarpoonedTargets[enemy.instanceId] || 0) > this.globalTurn;

          if (hasActiveMarks && !targetIsMarked) {
            // Une marque existe sur quelqu'un d'autre — pas possible de marquer une nouvelle cible
            this.addLog('Une cible est déjà marquée — ne peut réactiver que sur elle!'); success = false; break;
          }
          // Si c'est une réactivation, ignorer portée et ligne de vue
          if (!targetIsMarked) {
            // Première utilisation — portée + ligne droite obligatoire (pas de LoS)
            if (this._manhattan(caster.position, enemy.position) > spell.range) {
              this.addLog('Hors de portée !'); success = false; break;
            }
            const _qdx = enemy.position.x - caster.position.x;
            const _qdy = enemy.position.y - caster.position.y;
            if (_qdx !== 0 && _qdy !== 0) {
              this.addLog('Lance Soyeuse doit être lancée en ligne droite !'); success = false; break;
            }
          }
          // Réactivation : pas de check de portée ni ligne de vue
        } else if (spell.targetAll) {
          // From Downtown — bypass range, target any enemy
        } else if (this._manhattan(caster.position, enemy.position) > spell.range) {
          this.addLog('Hors de portée !'); success = false; break;
        }
        // Ligne de vue (sauf sorts globaux et ignoresLoS)
        if (spell.id !== 'hornet_q' && !spell.targetAll && !spell.ignoresLoS) {
          if (!this._hasLineOfSight(caster.position, enemy.position)) {
            this.addLog('Ligne de vue bloquée !'); success = false; break;
          }
        }
        // Filet (Stank) : exige une ligne droite orthogonale
        if (spell.requiresLine) {
          const rdx = enemy.position.x - caster.position.x;
          const rdy = enemy.position.y - caster.position.y;
          if (rdx !== 0 && rdy !== 0) {
            this.addLog('Sort en ligne droite uniquement !'); success = false; break;
          }
        }
        // Condition : cible doit avoir plus de HP max que le lanceur (Appel du chevalier)
        if (spell.conditionHigherHP && enemy.maxHP <= caster.maxHP) {
          this.addLog(`${caster.name} → ${spell.name} : la cible n'a pas plus de HP max !`);
          success = false; break;
        }
        // Quackshot W — Changement de proie : conditions vérifiées AVANT tout effet (correctif
        // validé par l'utilisateur : auparavant, un lancer refusé appliquait quand même les effets
        // de dégâts, ex. le DoT de Torche Sombre).
        let _qwCurrentTarget = null;
        if (spell.id === 'quackshot_w') {
          if (!caster.quackshotCurrentTarget) {
            this.addLog(`${caster.name} → ${spell.name} : aucune cible marquée`); success = false; break;
          }
          if (caster.quackshotCurrentTarget === enemy.instanceId) {
            this.addLog(`${caster.name} → ${spell.name} : sélectionnez une cible différente`); success = false; break;
          }
          _qwCurrentTarget = [...this._getEnemies(caster.playerIdx), ...this._getAllies(caster.playerIdx)].find(h => h.instanceId === caster.quackshotCurrentTarget);
          if (!_qwCurrentTarget || !_qwCurrentTarget.isAlive) {
            this.addLog(`${caster.name} → ${spell.name} : cible actuelle introuvable`); success = false; break;
          }
          if ((caster.quackshotCharges[_qwCurrentTarget.instanceId] || 0) === 0) {
            this.addLog(`${caster.name} → ${spell.name} : aucune charge à transférer`); success = false; break;
          }
        }
        // Quackshot R — Coup de grâce (1.7.0) : 15 + 0,15 AD dégâts physiques PAR CHARGE, comme le dit
        // sa description (avant : 25 + 0,1 AD une fois + 0,25 AD par charge sans armure) ; sans charge,
        // le sort est refusé
        const _qrCharges = spell.id === 'quackshot_r' ? (caster.quackshotCharges[enemy.instanceId] || 0) : 0;
        if (spell.id === 'quackshot_r' && _qrCharges === 0) {
          this.addLog(`${caster.name} → ${spell.name} : la cible n'a pas de charges`); success = false; break;
        }
        if (spell.splitRawPct) {
          // Dégâts mixtes : splitRawPct% bruts, reste en physiques
          const totalRaw = Math.floor(spell.baseDamage + caster.ad * (spell.adRatio || 0));
          const physRaw  = Math.floor(totalRaw * (1 - spell.splitRawPct));
          const rawPart  = totalRaw - physRaw;
          const physDmg  = this._reduceDmg(physRaw, 'physical', enemy, caster.armorPenPct || 0, 0);
          this._applySpellDamage(caster, spell, enemy, physDmg);
          if (enemy.isAlive) this._applyDamage(enemy, rawPart, caster, 'raw');
          this.addLog(`${caster.name} → ${spell.name} → ${enemy.name}: −${physDmg} phys + −${rawPart} bruts`);
        } else {
          const dmg = this._calcSpellDmg(caster, spell, enemy) * (spell.id === 'quackshot_r' ? _qrCharges : 1);
          this._applySpellDamage(caster, spell, enemy, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${enemy.name}: −${dmg} HP`);
        }
        this._applySpellEffects(spell, [enemy]);
        if (caster.passive === 'electro_passive') { caster.ap += 5; this.addLog(`${caster.name} — Passif : +5 AP`); }

        // Atrenus Q — Attirance (1.7.0) : la cible est tirée jusqu'à Atrenus (arrêtée par murs/héros)
        if (spell.atrenusPull && enemy.isAlive && enemy.position && caster.position) {
          if (this._pullToward(enemy, caster.position.x, caster.position.y, spell.range) > 0) {
            this.addLog(`${enemy.name} attiré vers (${enemy.position.x},${enemy.position.y})`);
            this._checkTrap(enemy);
            if (enemy.isAlive && enemy.roleId === 'roam') this._checkBrownCollection(enemy);
          }
        }

        // Quackshot Q — Chasse à l'épuisement : effets basés sur les charges
        if (spell.id === 'quackshot_q' && enemy.isAlive) {
          const charges = caster.quackshotCharges[enemy.instanceId] || 0;
          if (charges >= 16) {
            enemy.rootTurns = Math.max(enemy.rootTurns, 1);
            this.addLog(`${enemy.name} — Root appliqué (16+ charges)`);
          } else if (charges >= 8) {
            if (!enemy.statusEffects) enemy.statusEffects = [];
            const existingSlow = enemy.statusEffects.find(e => e.type === 'slow' && e.pmReduction === 2);
            if (!existingSlow) {
              enemy.statusEffects.push({ type: 'slow', pmReduction: 2, turns: 1 });
            }
            this.addLog(`${enemy.name} — Ralenti de 2 PM pendant 1 tour (8+ charges)`);
          }
        }

        // Quackshot W — Changement de proie : transférer 75 % (1.7.0, avant 50 %, min 1) des charges de la cible actuelle
        if (spell.id === 'quackshot_w') {
          // (conditions de validité déjà vérifiées avant les dégâts, voir plus haut)
          const currentTarget = _qwCurrentTarget;
          const charges = caster.quackshotCharges[currentTarget.instanceId] || 0;
          const transferred = Math.max(1, Math.floor(charges * 0.75));
          delete caster.quackshotCharges[currentTarget.instanceId];
          caster.quackshotCharges[enemy.instanceId] = (caster.quackshotCharges[enemy.instanceId] || 0) + transferred;
          caster.quackshotCurrentTarget = enemy.instanceId;
          this.addLog(`${caster.name} — Changement de proie: ${transferred} charge(s) transférée(s) de ${currentTarget.name} à ${enemy.name}`);
        }

        // Quackshot R — Coup de grâce : consomme toutes les charges
        if (spell.id === 'quackshot_r') {
          delete caster.quackshotCharges[enemy.instanceId];
          this.addLog(`${enemy.name} — Coup de grâce : ${_qrCharges} charges consommées`);
        }

        // Hornet Q — Lance Soyeuse : marquer la cible
        if (spell.id === 'hornet_q' && enemy.isAlive) {
          const hadMarkBefore = (caster.hornetHarpoonedTargets[enemy.instanceId] || 0) > this.globalTurn;
          caster.hornetHarpoonedTargets[enemy.instanceId] = this.globalTurn + 2;
          this.addLog(`${enemy.name} — Harponné par Lance Soyeuse (marque jusqu'au tour ${this.globalTurn + 2})`);
          // Tracker: si la cible avait déjà une marque, c'est une réactivation
          if (!caster.hornetIsReactivation) caster.hornetIsReactivation = {};
          caster.hornetIsReactivation[enemy.instanceId] = hadMarkBefore;
          caster.hornetDidNotUsePMThisTurn = false;

          // Réactivation : dégâts supplémentaires + téléportation
          if (hadMarkBefore) {
            const bonusDmg = Math.floor(25 + caster.ad * 0.4);
            this._applyDamage(enemy, bonusDmg, caster, 'physical');
            this.addLog(`${caster.name} — Lance Soyeuse (réactivation) : +${bonusDmg} dégâts bonus`);

            // Téléporter Hornet sur une case adjacente (non-diagonale) à l'ennemi marqué
            // (correctif de plantage : si les dégâts bonus ont tué la cible, elle n'a plus de
            // position — pas de téléportation, l'ancien code levait une erreur)
            const adjacentCells = !enemy.position ? [] : [
              { x: enemy.position.x, y: enemy.position.y - 1 }, // haut
              { x: enemy.position.x, y: enemy.position.y + 1 }, // bas
              { x: enemy.position.x - 1, y: enemy.position.y }, // gauche
              { x: enemy.position.x + 1, y: enemy.position.y }  // droite
            ];
            // Vérifier les cases valides (pas de mur, pas de héros)
            const allHeroPositions = new Set();
            for (const player of this.players) {
              for (const h of player.heroes) {
                if (h && h.isAlive) allHeroPositions.add(`${h.position.x},${h.position.y}`);
              }
            }
            const validCells = adjacentCells.filter(cell =>
              !this._wallFor(cell.x, cell.y, caster) &&
              !allHeroPositions.has(`${cell.x},${cell.y}`)
            );

            if (validCells.length > 0) {
              const randomCell = validCells[Math.floor(this.rng.next() * validCells.length)];
              caster.position.x = randomCell.x;
              caster.position.y = randomCell.y;
              this.addLog(`${caster.name} — Téléporté sur case adjacente`);
            } else {
              this.addLog(`${caster.name} — Aucune case adjacente disponible`);
            }
          }
        }

        // (Hornet W — Pourfandage aiguisé : attaque de base renforcée depuis 1.4.0, voir _autoAttackCore)

        // Pibot — Pinces robotiques : attirer la cible de pullCells cases
        if (spell.pullCells && enemy.isAlive) {
          const pdx = Math.sign(caster.position.x - enemy.position.x);
          const pdy = Math.sign(caster.position.y - enemy.position.y);
          for (let step = 0; step < spell.pullCells; step++) {
            const nx = enemy.position.x + pdx, ny = enemy.position.y + pdy;
            if (this._wallFor(nx, ny, enemy) || this.getHeroAt(nx, ny)) break;
            enemy.position = { x: nx, y: ny };
          }
          this.addLog(`${enemy.name} attiré de ${spell.pullCells} case(s) vers ${caster.name}`);
          this._checkTrap(enemy);
          if (enemy.roleId === 'roam') this._checkBrownCollection(enemy);
        }
        break;
      }
      case 'swap_enemy': {
        const enemy = target?.hero;
        if (!enemy || enemy.playerIdx === caster.playerIdx) { success = false; break; }
        if (this._manhattan(caster.position, enemy.position) > spell.range) {
          this.addLog('Hors de portée !'); success = false; break;
        }
        const casterPos = { ...caster.position };
        const enemyPos  = { ...enemy.position };
        caster.position = enemyPos;
        enemy.position  = casterPos;
        const dmgSwap = this._calcSpellDmg(caster, spell, enemy);
        this._applySpellDamage(caster, spell, enemy, dmgSwap);
        this.addLog(`${caster.name} → ${spell.name} → ${enemy.name}: échange + −${dmgSwap} HP`);
        this._applySpellEffects(spell, [enemy]);
        // Les deux héros peuvent déclencher des pièges/glyphes sur leur nouvelle case
        this._checkTrap(caster);
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this._checkTrap(enemy);
        if (enemy.roleId === 'roam') this._checkBrownCollection(enemy);
        break;
      }
      case 'trap': {
        const { x, y } = target;
        if (isWall(x, y))               { this.addLog('Impossible sur un mur !');           success = false; break; }
        if (this.getHeroAt(x, y))       { this.addLog('Un héros est sur cette case !');      success = false; break; }
        if (this.traps.some(t => t.x === x && t.y === y)) { this.addLog('Piège déjà posé ici !'); success = false; break; }
        if (this._manhattan(caster.position, { x, y }) > spell.range) { this.addLog('Hors de portée !'); success = false; break; }
        if (!spell.ignoresLoS && !this._hasLineOfSight(caster.position, { x, y })) {
          this.addLog('Ligne de vue bloquée !'); success = false; break;
        }
        this.traps.push({ x, y, turnsLeft: 3, permanent: !!spell.permanent,
          playerIdx: caster.playerIdx, ownerHero: caster,
          baseDamage: spell.baseDamage, adRatio: spell.adRatio, apRatio: spell.apRatio, damageType: spell.damageType });
        this.addLog(`${caster.name} pose un piège en (${x},${y})${spell.permanent ? ' (permanent)' : ' — 3 tours'}`);
        break;
      }
      case 'cone_zone': {
        const { x: cx2, y: cy2 } = target;
        const cdx = cx2 - caster.position.x, cdy = cy2 - caster.position.y;
        if (cdx !== 0 && cdy !== 0) { this.addLog('Cône : direction orthogonale requise !'); success = false; break; }
        if (cdx === 0 && cdy === 0) { this.addLog('Cible invalide !'); success = false; break; }
        const fdx = Math.sign(cdx), fdy = Math.sign(cdy);
        const coneHit = [];
        for (let gx = 0; gx < MAP_SIZE; gx++) {
          for (let gy = 0; gy < MAP_SIZE; gy++) {
            const fwd = fdx !== 0 ? (gx - caster.position.x) * fdx : (gy - caster.position.y) * fdy;
            const lat = fdx !== 0 ? Math.abs(gy - caster.position.y) : Math.abs(gx - caster.position.x);
            if (fwd >= 1 && fwd <= spell.range && lat <= fwd && !isWall(gx, gy)) {
              const e = this.getHeroAt(gx, gy);
              if (e && e.playerIdx !== caster.playerIdx) coneHit.push(e);
            }
          }
        }
        if (!coneHit.length) { this.addLog('Aucune cible dans le cône !'); success = false; break; }
        coneHit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        });
        this._applySpellEffects(spell, coneHit);
        break;
      }
      case 'bomb_zone': {
        const { x: bx, y: by } = target;
        if (isWall(bx, by)) { this.addLog('Position invalide !'); success = false; break; }
        this.bombZones.push({ cx: bx, cy: by, radius: 2, turnsLeft: 3, caster,
          baseDamage: spell.baseDamage, adRatio: spell.adRatio });
        this.addLog(`${caster.name} → ${spell.name} : zone de bombardement en (${bx},${by}) — 3 tours`);
        break;
      }
      case 'zaler_r': {
        // Zaler R — Magnetic Zone : zone 6×6 dont la case visée est la case haut-gauche du carré
        // central 2×2. Une seule zone par Zaler (un nouveau lancer remplace l'ancienne). Dure
        // 2 tours de Zaler : le tour du lancer et le suivant (décompte au début de son tour).
        // La recharge démarre au lancer (bloc commun de fin de castSpell).
        const { x: zx, y: zy } = target;
        const half = ZALER_ZONE_SIZE / 2 - 1;
        caster.zalerZone = { x0: zx - half, y0: zy - half, turnsLeft: 2 };
        this.addLog(`${caster.name} → ${spell.name} : zone magnétique ${ZALER_ZONE_SIZE}×${ZALER_ZONE_SIZE} créée (2 tours)`);
        break;
      }
      case 'aegis_q': {
        // Aegis Q — Pivot Fracassant : oriente le bouclier vers la case adjacente visée (même vide
        // ou mur) ; un ennemi sur la case subit une attaque de base renforcée de 50 + 0,4 AD
        // (effets à l'impact, Lame Bleue, sans critique, sans consommer l'AA) — comme Laser Beam
        const { x: ax, y: ay } = target || {};
        if (ax === undefined || this._manhattan(caster.position, { x: ax, y: ay }) !== 1) {
          this.addLog('Choisis une case adjacente (haut, bas, gauche ou droite) !'); success = false; break;
        }
        caster.aegisDir = { dx: ax - caster.position.x, dy: ay - caster.position.y };
        this.addLog(`${caster.name} → ${spell.name} : bouclier orienté vers (${ax},${ay})`);
        const foe = this.getHeroAt(ax, ay);
        if (foe && foe.isAlive && foe.playerIdx !== caster.playerIdx) {
          this._autoAttackCore(foe, { raw: Math.floor(spell.baseDamage + caster.ad * spell.adRatio), name: spell.name });
        }
        break;
      }
      case 'aegis_r': {
        // Aegis R — Impact : case à 1 ou 2 cases en ligne droite ; centre 150 + 0,8 AD + étourdi,
        // 8 cases autour + 5 en ligne derrière : 60 + 0,6 AD et −2 PM au prochain tour
        const { x: rx, y: ry } = target || {};
        const rdx = rx - caster.position.x, rdy = ry - caster.position.y;
        if (rx === undefined || (rdx !== 0 && rdy !== 0) || (rdx === 0 && rdy === 0)) {
          this.addLog('Ce sort ne peut être lancé qu\'en ligne droite !'); success = false; break;
        }
        // Pas de mur sur la case ni entre Aegis et elle (un héros devant ne bloque pas : la case
        // juste devant fait partie de la zone quand on vise à 2 cases)
        if (this._aegisImpactBlocked(caster, rx, ry)) {
          this.addLog('Pas de ligne de vue !'); success = false; break;
        }
        const { center, side } = this._aegisImpactCells(caster, rx, ry, spell.lineBehind ?? 5);
        const sideSpell = { ...spell, baseDamage: spell.sideBaseDamage, adRatio: spell.sideAdRatio };
        const centerFoe = this.getHeroAt(center.x, center.y);
        const sideFoes = side.map(c => this.getHeroAt(c.x, c.y));
        this.addLog(`${caster.name} → ${spell.name} en (${rx},${ry})`);
        if (centerFoe && centerFoe.isAlive && centerFoe.playerIdx !== caster.playerIdx) {
          const dmg = this._calcSpellDmg(caster, spell, centerFoe);
          this._applySpellDamage(caster, spell, centerFoe, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${centerFoe.name}: −${dmg} HP`);
          this._applySpellEffects({ effects: [{ type: 'stun', turns: 1 }] }, [centerFoe]);
        }
        const hit = [];
        for (const e of sideFoes) {
          if (!e || !e.isAlive || e.playerIdx === caster.playerIdx || hit.includes(e)) continue;
          hit.push(e);
          const dmg = this._calcSpellDmg(caster, sideSpell, e);
          this._applySpellDamage(caster, sideSpell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        }
        this._applySpellEffects({ effects: [{ type: 'slow', pmReduction: 2, turns: 1 }] }, hit.filter(e => e.isAlive));
        this._checkGameOver();
        break;
      }
      case 'nova_q': {
        // Nova Q : déplace le portail de la couleur du tour sur une case libre (portée vérifiée plus haut)
        const { x: qx, y: qy } = target || {};
        const P = caster.novaPortals;
        if (!P || qx === undefined) { success = false; break; }
        const color = this.novaQColor(), other = P[color === 'red' ? 'blue' : 'red'];
        if (isWall(qx, qy) || this.getHeroAt(qx, qy) || (other.x === qx && other.y === qy)) {
          this.addLog('Case invalide !'); success = false; break;
        }
        caster.novaPortals = { ...P, [color]: { x: qx, y: qy } };
        this.addLog(`${caster.name} → ${spell.name} : portail ${color === 'red' ? 'rouge' : 'bleu'} déplacé en (${qx},${qy})`);
        break;
      }
      case 'nova_wall': {
        const { x: nwx, y: nwy } = target || {};
        const nwdx = nwx - caster.position.x, nwdy = nwy - caster.position.y;
        if ((nwdx !== 0 && nwdy !== 0) || (nwdx === 0 && nwdy === 0)) {
          this.addLog('Direction orthogonale requise !'); success = false; break;
        }
        const nwCells = this._novaWallCells(caster, nwx, nwy, spell.wallWidth || 3);
        if (!nwCells.length) { this.addLog('Aucune case disponible pour le mur !'); success = false; break; }
        caster.novaWalls = [...caster.novaWalls, { cells: nwCells, turnsLeft: NOVA_WALL_TURNS }];
        this.addLog(`${caster.name} → ${spell.name} : mur posé (${nwCells.length} cases, ${NOVA_WALL_TURNS} tours)`);
        break;
      }
      case 'nova_r': {
        // Nova R : la case visée choisit la lane (zone à gold ou zone de soin), portée infinie
        const lane = this._novaLaneAt(target);
        if (!lane) { this.addLog('Choisis une zone à gold ou une zone de soin !'); success = false; break; }
        caster.novaUlt = { zoneId: lane, turnsLeft: NOVA_ULT_TURNS };
        this.addLog(`${caster.name} → ${spell.name} : ${ZONES.find(z => z.id === lane).name} désactivée (${NOVA_ULT_TURNS} tours)`);
        break;
      }
      case 'push_enemy': {
        const pushEnemy = target?.hero;
        if (!pushEnemy || pushEnemy.playerIdx === caster.playerIdx) { success = false; break; }
        if (this._manhattan(caster.position, pushEnemy.position) > spell.range) {
          this.addLog('Hors de portée !'); success = false; break;
        }
        const { dx: pdx, dy: pdy } = target;
        let _px = pushEnemy.position.x, _py = pushEnemy.position.y;
        for (let step = 1; step <= 3; step++) {
          const nx2 = _px + pdx, ny2 = _py + pdy;
          if (this._wallFor(nx2, ny2, pushEnemy) || this.getHeroAt(nx2, ny2)) break;
          _px = nx2; _py = ny2;
        }
        pushEnemy.position = { x: _px, y: _py };
        this.addLog(`${caster.name} → ${spell.name} → ${pushEnemy.name} poussé en (${_px},${_py})`);
        if (spell.damageType && spell.baseDamage) {
          const pdmg = this._calcSpellDmg(caster, spell, pushEnemy);
          this._applySpellDamage(caster, spell, pushEnemy, pdmg);
          this.addLog(`${caster.name} → ${spell.name} → ${pushEnemy.name}: −${pdmg} HP`);
        }
        this._applySpellEffects(spell, [pushEnemy]);
        this._checkTrap(pushEnemy);
        this._checkBombZone(pushEnemy);
        this._checkGameOver();
        break;
      }
      case 'hate_wall': {
        const { x: hwx, y: hwy } = target;
        const hwdx = hwx - caster.position.x, hwdy = hwy - caster.position.y;
        if ((hwdx !== 0 && hwdy !== 0) || (hwdx === 0 && hwdy === 0)) {
          this.addLog('Direction orthogonale requise !'); success = false; break;
        }
        if (Math.abs(hwdx) + Math.abs(hwdy) !== spell.range) {
          this.addLog(`Portée exacte ${spell.range} requise !`); success = false; break;
        }
        const perpDx = hwdy !== 0 ? 1 : 0, perpDy = hwdx !== 0 ? 1 : 0;
        const hwCells = [];
        const _hwHalf = Math.floor((spell.wallWidth || 3) / 2);   // 5 cases → 2 de chaque côté
        for (let off = -_hwHalf; off <= _hwHalf; off++) {
          const wx = hwx + perpDx * off, wy = hwy + perpDy * off;
          if (wx >= 0 && wx < MAP_SIZE && wy >= 0 && wy < MAP_SIZE && !isWall(wx, wy))
            hwCells.push({ x: wx, y: wy });
        }
        if (!hwCells.length) { this.addLog('Aucune case disponible pour le mur !'); success = false; break; }
        this.hateWalls.push({ cells: hwCells, ownerPlayerIdx: caster.playerIdx, turnsLeft: 2 });
        this.addLog(`${caster.name} → ${spell.name} : mur de haine posé (${hwCells.length} cases, 2 tours)`);
        break;
      }
      case 'swap_ally': {
        const ally = target?.hero;
        if (!ally || ally.playerIdx !== caster.playerIdx || ally === caster) {
          this.addLog('Cible invalide !'); success = false; break;
        }
        const _cPos = { ...caster.position };
        const _aPos = { ...ally.position };
        caster.position = _aPos;
        ally.position   = _cPos;
        this.addLog(`${caster.name} → ${spell.name} → ${ally.name} : échange de positions`);
        this._checkTrap(caster);
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this._checkTrap(ally);
        if (ally.roleId === 'roam') this._checkBrownCollection(ally);
        break;
      }
      case 'line_zone': {
        const { x, y } = target;
        const ldx = x - caster.position.x, ldy = y - caster.position.y;
        if (ldx !== 0 && ldy !== 0) { this.addLog('Doit être en ligne droite (orthogonale) !'); success = false; break; }
        const ldist = Math.abs(ldx) + Math.abs(ldy);
        if (ldist < spell.minRange || ldist > spell.maxRange) { this.addLog(`Portée invalide (${spell.minRange}–${spell.maxRange} cases) !`); success = false; break; }
        const udx = ldx === 0 ? 0 : Math.sign(ldx);
        const udy = ldy === 0 ? 0 : Math.sign(ldy);
        // Zaler Q — Laser Beam : premier ennemi sur la ligne, murs ignorés (les alliés ne bloquent pas)
        if (spell.zalerQ) {
          let first = null;
          for (let step = spell.minRange; step <= spell.maxRange && !first; step++) {
            const cx = caster.position.x + udx * step, cy = caster.position.y + udy * step;
            if (cx < 0 || cx >= MAP_SIZE || cy < 0 || cy >= MAP_SIZE) break;
            const e = this.getHeroAt(cx, cy);
            if (e && e.playerIdx !== caster.playerIdx) first = e;
          }
          if (!first) { this.addLog('Aucune cible sur la ligne !'); success = false; break; }
          this._zalerBeam(caster, spell, first);
          break;
        }
        const hit = [];
        for (let step = spell.minRange; step <= spell.maxRange; step++) {
          const cx = caster.position.x + udx * step, cy = caster.position.y + udy * step;
          if (cx < 0 || cx >= MAP_SIZE || cy < 0 || cy >= MAP_SIZE) break;
          const e = this.getHeroAt(cx, cy);
          if (e && e.playerIdx !== caster.playerIdx) hit.push(e);
        }
        if (!hit.length) { this.addLog('Aucune cible sur la ligne !'); success = false; break; }
        hit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        });
        this._applySpellEffects(spell, hit);
        if (caster.passive === 'electro_passive') { caster.ap += 5 * hit.length; this.addLog(`${caster.name} — Passif : +${5 * hit.length} AP`); }
        break;
      }
      case 'ally_hero': {
        const ally = target?.hero;
        if (!ally || ally.playerIdx !== caster.playerIdx) { success = false; break; }
        // Destinée (Gabriel R) : invincibilité
        if (spell.invincibility) {
          // Sur lui-même (patch 1.4.0) : le tour en cours ne compte pas, l'invincibilité dure
          // jusqu'à la fin de son PROCHAIN tour (avant : elle s'arrêtait dès la fin du tour du lancer).
          ally.invincibleTurnsLeft = ally === caster ? 2 : 1;
          ally.statusEffects = [];
          ally.rootTurns = 0;
          ally.hemorrhageTurns = 0;
          ally.maledictionTurns = 0;
          this.addLog(`${caster.name} → ${spell.name} → ${ally.name} : invincible jusqu'à la fin de son prochain tour !`);
          break;
        }
        // Buff PM (Miaou Miaou ! de Shana)
        if (spell.pmBuff) {
          ally.bonusPMNextTurn = (ally.bonusPMNextTurn || 0) + spell.pmBuff;
          this.addLog(`${caster.name} → ${spell.name} → ${ally.name}: +${spell.pmBuff} PM au prochain tour`);
          break;
        }
        const _echoHealBonus = this._consumeEchoCharges(caster);
        const baseHeal = Math.floor((spell.healBase || 0) + this._effectiveAP(caster) * (spell.healApRatio || 0))
                       + _echoHealBonus;
        const healFactor = ally.hemorrhageTurns > 0 ? 0.5 : 1;
        const heal = Math.floor(baseHeal * healFactor * (1 + (ally.healEfficiency || 0) / 100));
        ally.currentHP = Math.min(ally.maxHP, ally.currentHP + heal);
        this.stats.addHeal(caster.id, heal);
        if (ally !== caster) { if (!ally.buffedBy) ally.buffedBy = {}; ally.buffedBy[caster.id] = this.globalTurn; }
        this.addLog(`${caster.name} soigne ${ally.name} +${heal} HP${ally.hemorrhageTurns > 0 ? ' (hémorragie -50%)' : ''}${_echoHealBonus > 0 ? ` (+${_echoHealBonus} Écho)` : ''}`);
        // Passif Anastasia : +50 PO par soin (allié ou soi-même)
        if (caster.passive === 'anastasia_passive') {
          this._giveGold(caster, 50);
          this.addLog(`${caster.name} — Passif : +50 PO`);
        }
        // Passif Shana — Félin pour l'autre : se soigne du même montant
        if (caster.passive === 'shana_passive' && ally !== caster) {
          const selfHealFactor = caster.hemorrhageTurns > 0 ? 0.5 : 1;
          const selfHeal = Math.floor(heal * selfHealFactor);
          caster.currentHP = Math.min(caster.maxHP, caster.currentHP + selfHeal);
          this.stats.addHeal(caster.id, selfHeal);
          this.addLog(`${caster.name} — Passif : auto-soin +${selfHeal} HP`);
        }
        // Rune 8 — Assistant Magique : bouclier bonus sur l'allié soigné
        if (caster.runeId === 'assistant_magique' && !(caster.runeCd > 0) && ally !== caster) {
          const _r8Shield = Math.floor((80 + 0.5 * this._effectiveAP(caster)) * (1 + (ally.healEfficiency || 0) / 100));
          ally.shield = (ally.shield || 0) + _r8Shield;
          ally.shieldTurnsLeft = Math.max(ally.shieldTurnsLeft || 0, 3);
          this.stats.addShield(caster.id, _r8Shield);
          caster.runeCd = 4;
          this.addLog(`${caster.name} — Assistant Magique : ${ally.name} +${_r8Shield} bouclier (3 tours)`);
        }
        break;
      }
      case 'self': {
        if (spell.empoweredAttack) {
          caster.empoweredAttack = typeof spell.empoweredAttack === 'object'
            ? { ...spell.empoweredAttack }
            : { adRatio: spell.adRatio, apRatio: spell.apRatio };
          if (spell.empoweredAttack.hornetW) caster.hornetDidNotUsePMThisTurn = false;   // comme l'ancien W (passif Suture)
          this.addLog(`${caster.name} → ${spell.name}: prochaine attaque renforcée`);
        } else {
          const _echoShieldBonus = this._consumeEchoCharges(caster);
          const _shieldBase = Math.floor(
            (spell.shieldAmount || 0) +
            caster.ad * (spell.adShieldRatio || 0) +
            this._effectiveAP(caster) * (spell.apShieldRatio || 0)
          ) + _echoShieldBonus;
          const shield = Math.floor(_shieldBase * (1 + (caster.healEfficiency || 0) / 100));
          caster.shield += shield;
          // shieldTimerMax (Zaler W) : ne raccourcit pas la durée d'un bouclier déjà présent
          if (spell.shieldTurns) caster.shieldTurnsLeft = spell.shieldTimerMax ? Math.max(caster.shieldTurnsLeft || 0, spell.shieldTurns) : spell.shieldTurns;
          this.stats.addShield(caster.id, shield);
          this.addLog(`${caster.name} → ${spell.name}: bouclier +${shield}${_echoShieldBonus > 0 ? ` (+${_echoShieldBonus} Écho)` : ''}`);
        }
        break;
      }
      case 'stealth_dash': {
        const { x, y } = target;
        const dx = x - caster.position.x, dy = y - caster.position.y;
        // Must be orthogonal (not diagonal) and within range
        if ((dx !== 0 && dy !== 0) || Math.abs(dx) + Math.abs(dy) > spell.range) {
          this.addLog('Destination invalide (en ligne droite uniquement) !'); success = false; break;
        }
        if (this.getHeroAt(x, y)) { this.addLog('Case occupée !'); success = false; break; }
        if (this._wallFor(x, y, caster)) { this.addLog('Destination invalide (mur) !'); success = false; break; }
        // Sort « à travers un mur seulement » (throughWallOnly) — Vérifier qu'il y a un mur sur le chemin
        if (spell.throughWallOnly) {
          let hasWallOnPath = false;
          const stepCount = Math.abs(dx) + Math.abs(dy);
          const stepDx = dx === 0 ? 0 : dx / Math.abs(dx);
          const stepDy = dy === 0 ? 0 : dy / Math.abs(dy);
          for (let step = 1; step < stepCount; step++) {
            const checkX = caster.position.x + stepDx * step;
            const checkY = caster.position.y + stepDy * step;
            if (this._wallFor(checkX, checkY, caster)) {
              hasWallOnPath = true;
              break;
            }
          }
          if (!hasWallOnPath) { this.addLog('Pas de mur sur le chemin !'); success = false; break; }
        }
        caster.position = { x, y };
        // Cupidon W — Dans les nuages (1.6.3) : la prochaine attaque de base est renforcée (Lame
        // Bleue) et inflige +0,75×AD dégâts physiques (bonus hors critique). Remplace l'ancien
        // +0,25×AD sur toutes les attaques du tour.
        if (spell.cupidonW) {
          caster.empoweredAttack = { damageType: 'physical', baseDamage: 0, adRatio: 0.75, apRatio: 0 };
          this.addLog(`${caster.name} → ${spell.name} : prochaine attaque renforcée (+${Math.floor(caster.ad * 0.75)})`);
        }
        // Bonus next attack (Layia Petit Bond)
        if (spell.bonusNextAttackAP) {
          caster.layiaBonusNextAttack = Math.floor(this._effectiveAP(caster) * spell.bonusNextAttackAP);
          this.addLog(`${caster.name} → ${spell.name}: prochaine attaque +${caster.layiaBonusNextAttack}`);
        }
        if (!spell.noDamageOnLand) {
          // Damage all adjacent enemies (chebyshev 1)
          const hit = this._getEnemies(caster.playerIdx).filter(e =>
            e.position && this._chebyshev(caster.position, e.position) <= 1
          );
          if (hit.length) {
            hit.forEach(e => {
              const dmg = this._calcSpellDmg(caster, spell, e);
              this._applySpellDamage(caster, spell, e, dmg);
              this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
            });
            if (caster.passive === 'electro_passive') { caster.ap += 5 * hit.length; this.addLog(`${caster.name} — Passif : +${5 * hit.length} AP`); }
          } else {
            this.addLog(`${caster.name} → ${spell.name} (aucune cible adjacente)`);
          }
        } else if (!spell.bonusNextAttackAP) {
          this.addLog(`${caster.name} → ${spell.name}`);
        }
        // Onys Q (1.7.0) : à 50 Rage ou plus, consomme 50 Rage pour se soigner de 0,4 AD
        if (spell.onysQ && caster.isAlive && caster.currentMana >= 50) {
          caster.currentMana -= 50;
          const healed = this._itemHeal(caster, Math.floor(caster.ad * 0.4));
          this.addLog(`${caster.name} → ${spell.name} : −50 rage, +${healed} HP`);
        }
        this._checkBrownCollection(caster);
        this._checkTrap(caster);
        break;
      }
      case 'abyss_w': {
        // Dash en ligne droite (orthogonal, max spell.range cases)
        const { x: wx, y: wy } = target;
        const wdx = wx - caster.position.x, wdy = wy - caster.position.y;
        if ((wdx !== 0 && wdy !== 0) || Math.abs(wdx) + Math.abs(wdy) > spell.range) {
          this.addLog('Nuisance noire : destination en ligne droite uniquement !'); success = false; break;
        }
        if (this.getHeroAt(wx, wy)) { this.addLog('Case occupée !'); success = false; break; }
        // pas à travers un mur (ni un Mur Astral adverse) : on avance case par case jusqu'à la destination
        { let _awBlocked = false;
          for (let k = 1; k <= Math.abs(wdx) + Math.abs(wdy); k++) {
            if (this._wallFor(caster.position.x + Math.sign(wdx) * k, caster.position.y + Math.sign(wdy) * k, caster)) { _awBlocked = true; break; }
          }
          if (_awBlocked) { this.addLog('Chemin bloqué par un mur !'); success = false; break; } }
        caster.position = { x: wx, y: wy };
        this._checkBrownCollection(caster);
        this._checkTrap(caster);
        // Correctif de plantage : lanceur tué par un piège à l'arrivée → pas de DoT
        if (!caster.position) break;
        // Appliquer DOT aux ennemis à ≤ 3 cases (manhattan)
        const dotDmgPerTurn = Math.floor(spell.baseDamage + this._effectiveAP(caster) * spell.apRatio);
        const dotTargets = this._getEnemies(caster.playerIdx).filter(e =>
          e.isAlive && e.position && this._manhattan(caster.position, e.position) <= 3
        );
        dotTargets.forEach(e => {
          (e.dots = e.dots || []).push({ dmgPerTurn: dotDmgPerTurn, turns: 3, caster, type: 'magical', label: 'Nuisance noire' });
          this.addLog(`${e.name} subit Nuisance noire : −${dotDmgPerTurn} dégâts magiques/tour pendant 3 tours`);
          if (!e.debuffContributors) e.debuffContributors = {};
          e.debuffContributors[caster.id] = this.globalTurn;
        });
        if (!dotTargets.length) this.addLog(`${caster.name} → Nuisance noire (aucune cible à portée)`);
        break;
      }
      case 'abyss_r': {
        // Nuit infinie : dash sur un ennemi à 8-10 cases (sans ligne de vue)
        const rEnemy = target?.hero;
        if (!rEnemy || rEnemy.playerIdx === caster.playerIdx) { success = false; break; }
        const rDist = this._manhattan(caster.position, rEnemy.position);
        if (rDist < (spell.minRange || 8) || rDist > spell.range) {
          this.addLog(`Nuit infinie : la cible doit être à ${spell.minRange || 8}–${spell.range} cases !`);
          success = false; break;
        }
        const rFreeAdj = this._getAdjacentFreeCells(rEnemy.position, caster);
        if (!rFreeAdj.length) { this.addLog('Aucune case libre autour de la cible !'); success = false; break; }
        caster.position = rFreeAdj.reduce((best, c) =>
          this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best
        );
        this._checkBrownCollection(caster);
        this._checkTrap(caster);
        const rDmg = this._calcSpellDmg(caster, spell, rEnemy);
        this._applySpellDamage(caster, spell, rEnemy, rDmg);
        this.addLog(`${caster.name} → Nuit infinie → ${rEnemy.name}: −${rDmg} HP`);
        break;
      }
      case 'faena_w': {
        // Boost : se déplace d'une case (sans PM) + +1 PO ce tour
        const { x: fwx, y: fwy } = target;
        if (this._manhattan(caster.position, { x: fwx, y: fwy }) !== 1) {
          this.addLog('Boost : case adjacente requise !'); success = false; break;
        }
        if (this._wallFor(fwx, fwy, caster)) { this.addLog('Case invalide !'); success = false; break; }
        if (this.getHeroAt(fwx, fwy)) { this.addLog('Case occupée !'); success = false; break; }
        caster.position = { x: fwx, y: fwy };
        caster.faenaBonusPOTurn = (caster.faenaBonusPOTurn || 0) + 1;
        this.addLog(`${caster.name} → ${spell.name}: déplacement en (${fwx},${fwy}) +1 PO ce tour`);
        this._checkTrap(caster);
        break;
      }
      case 'faena_r': {
        // Flèches de douleur : zone 1-3-1, peut critiquer selon le % de chance de coup critique
        const { x: frx, y: fry } = target;
        if (this._manhattan(caster.position, { x: frx, y: fry }) > spell.range) {
          this.addLog('Hors de portée !'); success = false; break;
        }
        const frHit = this._getEnemies(caster.playerIdx).filter(e =>
          Math.abs(e.position.x - frx) + Math.abs(e.position.y - fry) <= 1
        );
        if (!frHit.length) { this.addLog('Aucune cible dans la zone !'); success = false; break; }
        const frCritChance  = caster.critChance || 0;
        const frIsCrit      = frCritChance > 0 && this.rng.next() * 100 < frCritChance;
        const frCritMult    = (caster.items.includes('lame_d_infini') ? 2.6 : 2.0) + this._faenaCritBonus(caster);
        const armorPenFr    = this._armorPenFlat(caster);
        const armorPenPctFr = (caster.items.includes('arc_perforant_anges') || caster.items.includes('arc_des_morts')) ? 35 : caster.items.includes('arc_percant') ? 20 : 0;
        frHit.forEach(e => {
          const baseRaw = spell.baseDamage + spell.adRatio * caster.ad + frCritChance;
          const rawFr   = Math.floor(baseRaw * (frIsCrit ? frCritMult : 1));
          const dmgFr   = this._reduceDmg(rawFr, 'physical', e, armorPenFr, 0, armorPenPctFr);
          this._applySpellDamage(caster, spell, e, dmgFr);
          this.addLog(`${caster.name} → ${spell.name}${frIsCrit ? ' CRITIQUE' : ''} → ${e.name}: −${dmgFr} HP`);
        });
        this._applySpellEffects(spell, frHit);
        break;
      }
      case 'pibot_w': {
        // Station de recharge : actif sur soi-même, empowered next AA
        caster.empoweredAttack = { baseDamage: spell.baseDamage, adRatio: 0, apRatio: spell.apRatio, damageType: 'magical' };
        this.addLog(`${caster.name} → ${spell.name}: prochaine AA renforcée (${spell.baseDamage} + ${spell.apRatio} AP)`);
        break;
      }
      case 'pibot_r': {
        // Méga-Pibot : zone 1-3-1 en ligne droite + bouclier AP
        const { x: prx, y: pry } = target;
        const prdx = prx - caster.position.x, prdy = pry - caster.position.y;
        if (prdx !== 0 && prdy !== 0) {
          this.addLog('Méga-Pibot : ligne droite orthogonale requise !'); success = false; break;
        }
        if (this._manhattan(caster.position, { x: prx, y: pry }) > spell.range) {
          this.addLog('Hors de portée !'); success = false; break;
        }
        const prHit = this._getEnemies(caster.playerIdx).filter(e =>
          Math.abs(e.position.x - prx) + Math.abs(e.position.y - pry) <= 1
        );
        if (!prHit.length) { this.addLog('Aucune cible dans la zone !'); success = false; break; }
        prHit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        });
        const shieldVal = Math.floor(this._effectiveAP(caster) * (1 + (caster.healEfficiency || 0) / 100));
        if (shieldVal > 0) {
          caster.shield = Math.max(caster.shield || 0, shieldVal);
          caster.shieldTurnsLeft = 2;
          this.addLog(`${caster.name} → ${spell.name}: bouclier +${shieldVal} (2 tours)`);
        }
        this._applySpellEffects(spell, prHit);
        break;
      }
      case 'pm_sacrifice': {
        const sacrificed = this.movementLeft;
        if (sacrificed === 0) { this.addLog('Aucun PM à sacrifier !'); success = false; break; }
        const bonusAD = Math.floor(sacrificed * caster.ad * 0.20);
        const bonusAP = Math.floor(sacrificed * caster.ap * 0.20);
        caster.ad         += bonusAD;
        caster.ap         += bonusAP;
        caster.tueurBonusAD = (caster.tueurBonusAD || 0) + bonusAD;
        caster.tueurBonusAP = (caster.tueurBonusAP || 0) + bonusAP;
        this.movementLeft = 0;
        this.addLog(`${caster.name} → ${spell.name}: sacrifie ${sacrificed} PM → +${bonusAD} AD & +${bonusAP} AP (jusqu'au prochain tour)`);
        break;
      }
      case 'cell': {
        const { x, y } = target;
        if (this._wallFor(x, y, caster)) { this.addLog('Destination invalide !'); success = false; break; }
        if (this.getHeroAt(x, y)) { this.addLog('Case occupée !');         success = false; break; }
        caster.position = { x, y };
        this.addLog(`${caster.name} → ${spell.name}`);
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this._checkTrap(caster);
        break;
      }
      case 'zone': {
        const { x, y } = target;
        if (!spell.ignoresLoS && !this._hasLineOfSight(caster.position, { x, y })) {
          this.addLog('Ligne de vue bloquée !'); success = false; break;
        }
        const sz  = spell.zone.size;
        // Penelope Q (1.7.0) : bouclier aux alliés dans le carré
        if (spell.allyShieldSquare) {
          const allies = this._getAllies(caster.playerIdx).filter(a =>
            a.isAlive && a.position && Math.abs(a.position.x - x) <= sz && Math.abs(a.position.y - y) <= sz);
          if (!allies.length) { this.addLog('Aucun allié dans la zone !'); success = false; break; }
          const base = Math.floor(spell.shieldBase + this._effectiveAP(caster) * spell.shieldAPRatio);
          allies.forEach(a => {
            const val = Math.floor(base * (1 + (a.healEfficiency || 0) / 100));
            a.shield = Math.max(a.shield || 0, val);
            a.shieldTurnsLeft = Math.max(a.shieldTurnsLeft || 0, spell.shieldTurns);
            this.stats.addShield(caster.id, val);
            this.addLog(`${caster.name} → ${spell.name} → ${a.name}: bouclier +${val} (${spell.shieldTurns} tours)`);
          });
          break;
        }
        const hit = this._getEnemies(caster.playerIdx).filter(e =>
          Math.abs(e.position.x - x) <= sz && Math.abs(e.position.y - y) <= sz
        );
        if (!hit.length) { this.addLog('Aucune cible dans la zone !'); success = false; break; }
        hit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        });
        this._applySpellEffects(spell, hit);
        if (caster.passive === 'electro_passive') { caster.ap += 5 * hit.length; this.addLog(`${caster.name} — Passif : +${5 * hit.length} AP`); }
        break;
      }
      case 'dash_to_ally': {
        const ally = target?.hero;
        if (!ally || ally.playerIdx !== caster.playerIdx || ally === caster) { success = false; break; }
        const freeAdj = this._getAdjacentFreeCells(ally.position, caster);
        if (!freeAdj.length) { this.addLog('Aucune case libre autour de l\'allié !'); success = false; break; }
        const dest = freeAdj.reduce((best, c) =>
          this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best
        );
        caster.position = dest;
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this._checkTrap(caster);
        this.addLog(`${caster.name} → ${spell.name} → aux côtés de ${ally.name}`);
        break;
      }
      case 'no_target': {
        // Aegis W — Repoussement blindé : 8 cases autour (diagonales comprises) ; dégâts, puis
        // chaque ennemi touché est repoussé d'une case (en diagonale s'il est en diagonale) et
        // donne 50 + 5 % des HP max d'Aegis en bouclier (3 tours)
        if (spell.aegisW) {
          const foes = this._getEnemies(caster.playerIdx).filter(e =>
            e.isAlive && e.position && this._chebyshev(caster.position, e.position) === 1);
          this.addLog(`${caster.name} → ${spell.name}`);
          for (const e of foes) {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          }
          if (foes.length) {
            const per = Math.floor((spell.shieldBase + caster.maxHP * spell.shieldMaxHpPct) * (1 + (caster.healEfficiency || 0) / 100));
            caster.shield = (caster.shield || 0) + per * foes.length;
            caster.shieldTurnsLeft = Math.max(caster.shieldTurnsLeft || 0, spell.shieldTurns);
            this.addLog(`${caster.name} → ${spell.name} : bouclier +${per * foes.length} (${spell.shieldTurns} tours)`);
          }
          for (const e of foes) {
            if (!e.isAlive || !e.position) continue;
            const nx = e.position.x + Math.sign(e.position.x - caster.position.x);
            const ny = e.position.y + Math.sign(e.position.y - caster.position.y);
            if (this._wallFor(nx, ny, e) || this.getHeroAt(nx, ny)) continue;
            e.position = { x: nx, y: ny };
            this.addLog(`${e.name} repoussé vers (${nx},${ny})`);
            this._checkTrap(e);
            if (e.isAlive && e.roleId === 'roam') this._checkBrownCollection(e);
          }
          this._checkGameOver();
          break;
        }
        // Sylvia — Appel de la forêt : +1 arbre par tour
        if (spell.sylviaR) {
          caster.sylviaTreesPerTurn = (caster.sylviaTreesPerTurn || 1) + 1;
          this.addLog(`${caster.name} → ${spell.name} : ${caster.sylviaTreesPerTurn} arbres plantés par tour`);
          break;
        }
        // Sinys — Découpe enragée : renforce la prochaine AA
        if (spell.sinysQ) {
          const _sRage = Math.floor(caster.currentMana * 0.40);
          caster.currentMana -= _sRage;
          caster.empoweredAttack = { damageType: 'physical', baseDamage: spell.baseDamage, adRatio: spell.adRatio, apRatio: 0, sinysRageDmg: _sRage, sinysHeal: true };
          this.addLog(`${caster.name} → ${spell.name} : prochaine AA renforcée (+${spell.baseDamage + Math.floor(caster.ad * spell.adRatio) + _sRage} brut estimé)`);
          break;
        }
        // Sinys — Rage protectrice : bouclier 70+0,6AD+30%Rage
        if (spell.sinysW) {
          const _sRageW = Math.floor(caster.currentMana * 0.30);
          caster.currentMana -= _sRageW;
          const _shieldVal = Math.floor((spell.baseDamage + caster.ad * spell.adRatio + _sRageW) * (1 + (caster.healEfficiency || 0) / 100));
          caster.shield = Math.max(caster.shield || 0, _shieldVal);
          caster.shieldTurnsLeft = 4;
          this.addLog(`${caster.name} → ${spell.name} : bouclier +${_shieldVal} (4 tours)`);
          // Dégâts physiques égaux au bouclier aux ennemis adjacents
          if (_shieldVal > 0 && caster.position) {
            this._getEnemies(caster.playerIdx).filter(e =>
              e.isAlive && e.position && this._chebyshev(caster.position, e.position) <= 1
            ).forEach(e => {
              const _wDmg = this._reduceDmg(_shieldVal, 'physical', e);
              this._applyDamage(e, _wDmg, caster, 'physical');
              this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${_wDmg} dégâts physiques`);
            });
            this._checkGameOver();
          }
          break;
        }
        // Sinys — Rage ultime : +2PM + explosion en fin de tour
        if (spell.sinysR) {
          this.movementLeft = Math.min(caster.pm, this.movementLeft + 2);
          caster.sinysRDmgData = { base: spell.baseDamage, adRatio: spell.adRatio, rage: caster.currentMana };
          caster.currentMana = 0;
          caster.sinysRActive = true;
          this.addLog(`${caster.name} → ${spell.name} : +2 PM, explosion en fin de tour`);
          break;
        }
        // Egnamita — Activation Insensée : frappe tous les ennemis affectés par un DOT
        if (spell.egnamitaR) {
          const _erHit = this._getEnemies(caster.playerIdx).filter(e => e.isAlive && (e.dots || []).length > 0);
          if (!_erHit.length) { this.addLog('Aucun ennemi affecté par un DOT !'); success = false; break; }
          _erHit.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
            if (e.isAlive) {
              this._applyHemorrhage(caster, e);
              this.addLog(`${e.name} — Hémorragie !`);
            }
          });
          this._checkGameOver();
          break;
        }
        // Grolith — Éboulement : tous les ennemis adjacents à un mur
        if (spell.grolihtEboulement) {
          const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
          const hit = this._getEnemies(caster.playerIdx).filter(e => {
            if (!e.position) return false;
            const manhattan = Math.abs(e.position.x - caster.position.x) + Math.abs(e.position.y - caster.position.y);
            if (manhattan > 20) return false;
            return dirs.some(d => {
              const nx = e.position.x + d.dx, ny = e.position.y + d.dy;
              return isWall(nx, ny);
            });
          });
          if (!hit.length) { this.addLog('Aucun ennemi adjacent à un mur !'); success = false; break; }
          hit.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          });
          this._applySpellEffects(spell, hit);
          this._checkGameOver();
          break;
        }
        // Fenino — Figez vous ! : active le tracking d'adjacence durant le tour
        if (spell.feninoR) {
          caster.feninoRActive = true;
          caster.feninoRTagged = new Set();
          this._feninoRCheckAdjacent(caster);
          this.addLog(`${caster.name} → ${spell.name} : actif ce tour !`);
          break;
        }
        // Shana — À la Rescousse : soigne tous les alliés
        if (spell.healAllAllies) {
          const _echoHealBonus2 = this._consumeEchoCharges(caster);
          const baseHeal = Math.floor((spell.healBase || 0) + this._effectiveAP(caster) * (spell.healApRatio || 0))
                         + _echoHealBonus2;
          const targets  = this._getAllies(caster.playerIdx);
          targets.forEach(ally => {
            const healFactor = ally.hemorrhageTurns > 0 ? 0.5 : 1;
            const heal = Math.floor(baseHeal * healFactor * (1 + (ally.healEfficiency || 0) / 100));
            ally.currentHP = Math.min(ally.maxHP, ally.currentHP + heal);
            this.addLog(`${caster.name} → ${spell.name} → ${ally.name}: +${heal} HP${ally.hemorrhageTurns > 0 ? ' (hémorragie -50%)' : ''}${_echoHealBonus2 > 0 ? ` (+${_echoHealBonus2} Écho)` : ''}`);
            // Passif Anastasia : +50 PO par soin
            if (caster.passive === 'anastasia_passive') {
              this._giveGold(caster, 50);
              this.addLog(`${caster.name} — Passif : +50 PO`);
            }
            // Passif Shana : se soigne pour chaque allié soigné (hors soi-même)
            if (caster.passive === 'shana_passive' && ally !== caster) {
              const selfFactor = caster.hemorrhageTurns > 0 ? 0.5 : 1;
              const selfHeal = Math.floor(heal * selfFactor);
              caster.currentHP = Math.min(caster.maxHP, caster.currentHP + selfHeal);
              this.addLog(`${caster.name} — Passif : +${selfHeal} HP`);
            }
          });
          break;
        }
        // Salena — Découpage : auto-attaques infligent 10%+0.04*AP HP max en dégâts bruts ce tour
        if (spell.decoupage) {
          caster.decoupageActive = true;
          this.addLog(`${caster.name} → ${spell.name}: attaques de base renforcées ce tour`);
          break;
        }
        // Chronos — Rollback : retour à la position de début de tour
        if (spell.rollback) {
          const dest = caster.chronosStartPos;
          if (!dest) { this.addLog('Position de départ inconnue !'); success = false; break; }
          if (!this.getHeroAt(dest.x, dest.y)) {
            caster.position = { ...dest };
            this.addLog(`${caster.name} → ${spell.name}: retour en (${dest.x},${dest.y})`);
          } else {
            const adj = this._getAdjacentFreeCells(dest, caster);
            if (!adj.length) { this.addLog(`${spell.name} : aucune case disponible !`); success = false; break; }
            const closest = adj.reduce((best, c) =>
              this._chebyshev(dest, c) < this._chebyshev(dest, best) ? c : best
            );
            caster.position = closest;
            this.addLog(`${caster.name} → ${spell.name}: position de départ occupée, case adjacente (${closest.x},${closest.y})`);
          }
          this._checkTrap(caster);
          if (caster.roleId === 'roam') this._checkBrownCollection(caster);
          // Rollback — dégâts AoE autour du point de réapparition
          // (correctif de plantage : rien si le lanceur a été tué par un piège à l'arrivée)
          if (spell.damageType && spell.baseDamage && caster.position) {
            const _rbPos = caster.position;
            this._getEnemies(caster.playerIdx).filter(e =>
              e.isAlive && e.position && this._manhattan(_rbPos, e.position) <= 3
            ).forEach(e => {
              const rdmg = this._calcSpellDmg(caster, spell, e);
              this._applySpellDamage(caster, spell, e, rdmg);
              this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${rdmg} HP`);
            });
          }
          // Rollback — soin de 120 + 1,1×AP
          const _rbHeal = Math.floor(120 + 1.1 * this._effectiveAP(caster));
          caster.currentHP = Math.min(caster.maxHP, caster.currentHP + _rbHeal);
          this.addLog(`${caster.name} → ${spell.name} : +${_rbHeal} HP`);
          break;
        }
        // Layia — Vision : +PO d'attaque ce tour
        if (spell.layiaBonusPO) {
          caster.layiaBonusPOTurn = (caster.layiaBonusPOTurn || 0) + spell.layiaBonusPO;
          this.addLog(`${caster.name} → ${spell.name}: +${spell.layiaBonusPO} PO d'attaque ce tour`);
          break;
        }
        // Layia — Double Cibles : double le nombre d'attaques de base autorisées ce tour
        if (spell.layiaDoubleAttacks) {
          this.autoAttacksAllowed *= 2;
          this.addLog(`${caster.name} → ${spell.name}: attaques de base doublées (${this.autoAttacksAllowed} disponibles)`);
          break;
        }
        if (spell.nearestAllyCleanse) {
          const allies = this._getAllies(caster.playerIdx).filter(a => a !== caster && a.isAlive && a.position);
          if (!allies.length) { this.addLog('Aucun allié vivant !'); success = false; break; }
          const nearest = allies.reduce((best, a) =>
            this._manhattan(caster.position, a.position) < this._manhattan(caster.position, best.position) ? a : best
          );
          if (this._manhattan(caster.position, nearest.position) > spell.range) { this.addLog('Aucun allié à portée !'); success = false; break; }
          const hadDebuff = (nearest.statusEffects || []).length > 0 || nearest.hemorrhageTurns > 0 || nearest.maledictionTurns > 0;
          nearest.statusEffects    = [];
          nearest.hemorrhageTurns  = 0;
          nearest.maledictionTurns = 0;
          if (hadDebuff) {
            this.addLog(`${caster.name} → ${spell.name} → ${nearest.name}: tous les débuffs supprimés !`);
          } else {
            const _echoHealBonus3 = this._consumeEchoCharges(caster);
            const baseHeal  = Math.floor((spell.healBase || 0) + this._effectiveAP(caster) * (spell.healApRatio || 0))
                            + _echoHealBonus3;
            const heal      = Math.floor(baseHeal * (1 + (nearest.healEfficiency || 0) / 100));
            nearest.currentHP = Math.min(nearest.maxHP, nearest.currentHP + heal);
            this.addLog(`${caster.name} → ${spell.name} → ${nearest.name}: +${heal} HP${_echoHealBonus3 > 0 ? ` (+${_echoHealBonus3} Écho)` : ''}`);
          }
          break;
        }
        // ── Patch 1.7.0 ──
        // Taarav W — Tornade : ennemis à ≤ 5 cases de la boule attirés sur une case adjacente à la
        // boule (la plus proche d'eux), puis dégâts
        if (spell.taaravW) {
          const ball = this._taaravBallPos(caster);
          const foes = ball ? this._getEnemies(caster.playerIdx).filter(e =>
            e.isAlive && e.position && this._manhattan(ball, e.position) <= 5) : [];
          if (!foes.length) { this.addLog('Aucune cible près de la boule de vent !'); success = false; break; }
          foes.sort((a, b) => this._manhattan(ball, a.position) - this._manhattan(ball, b.position));
          for (const e of foes) {
            if (!e.isAlive || !e.position) continue;
            if (this._manhattan(ball, e.position) > 1) {
              const free = this._getAdjacentFreeCells(ball, e);
              if (free.length) {
                e.position = free.reduce((best, c) =>
                  this._manhattan(e.position, c) < this._manhattan(e.position, best) ? c : best);
                this.addLog(`${e.name} attiré vers (${e.position.x},${e.position.y})`);
                this._checkTrap(e);
                if (e.isAlive && e.roleId === 'roam') this._checkBrownCollection(e);
              }
            }
            if (!e.isAlive) continue;
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          }
          this._checkGameOver();
          break;
        }
        // Taarav R — Folie élémentaire : ennemis à ≤ 6 cases de la boule, dégâts + brûlure 3 tours
        if (spell.taaravR) {
          const ball = this._taaravBallPos(caster);
          const foes = ball ? this._getEnemies(caster.playerIdx).filter(e =>
            e.isAlive && e.position && this._manhattan(ball, e.position) <= 6) : [];
          if (!foes.length) { this.addLog('Aucune cible près de la boule de vent !'); success = false; break; }
          const dot = Math.floor(spell.dotBase + this._effectiveAP(caster) * spell.dotApRatio);
          foes.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
            if (!e.isAlive) return;
            (e.dots = e.dots || []).push({ dmgPerTurn: dot, turns: spell.dotTurns, caster, type: 'magical', label: spell.name });
            this.addLog(`${e.name} brûle : −${dot} dégâts magiques/tour pendant ${spell.dotTurns} tours`);
            if (!e.debuffContributors) e.debuffContributors = {};
            e.debuffContributors[caster.id] = this.globalTurn;
          });
          this._checkGameOver();
          break;
        }
        // Nejir W — À la rescousse : téléportation sur la lance (en ligne, ≤ 5 cases), puis
        // ralentissement 2 PM + dégâts aux ennemis à ≤ 4 cases
        if (spell.nejirW) {
          const lance = caster.nejirLance;
          if (!lance) { this.addLog('Aucune lance plantée !'); success = false; break; }
          if ((caster.rootTurns || 0) > 0) { this.addLog(`${caster.name} est immobilisé — dash bloqué !`); success = false; break; }
          if ((lance.x !== caster.position.x && lance.y !== caster.position.y)
              || this._manhattan(caster.position, lance) > spell.range) {
            this.addLog('La lance doit être en ligne droite à 5 cases ou moins !'); success = false; break;
          }
          const occ = this.getHeroAt(lance.x, lance.y);
          let dest = (!occ || occ === caster) ? { ...lance } : null;
          if (!dest) {
            const free = this._getAdjacentFreeCells(lance, caster);
            if (!free.length) { this.addLog('Aucune case libre près de la lance !'); success = false; break; }
            dest = free.reduce((best, c) =>
              this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best);
          }
          caster.position = dest;
          caster.nejirLance = null;
          this.addLog(`${caster.name} → ${spell.name} : téléporté en (${dest.x},${dest.y})`);
          this._checkBrownCollection(caster);
          this._checkTrap(caster);
          if (!caster.position) break;
          const foes = this._getEnemies(caster.playerIdx).filter(e =>
            e.isAlive && e.position && this._manhattan(caster.position, e.position) <= 4);
          foes.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          });
          this._applySpellEffects({ effects: [{ type: 'slow', pmReduction: 2, turns: 1 }] }, foes);
          this._checkGameOver();
          break;
        }
        // Nejir R — Tonnerre : croix de 4 cases dans les 4 directions (un mur arrête la ligne)
        if (spell.nejirR) {
          const cells = new Set();
          for (const d of [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }]) {
            for (let k = 1; k <= 4; k++) {
              const cx = caster.position.x + d.dx * k, cy = caster.position.y + d.dy * k;
              if (cx < 0 || cy < 0 || cx >= MAP_SIZE || cy >= MAP_SIZE || this._wallFor(cx, cy, caster)) break;
              cells.add(`${cx},${cy}`);
            }
          }
          const foes = this._getEnemies(caster.playerIdx).filter(e =>
            e.isAlive && e.position && cells.has(`${e.position.x},${e.position.y}`));
          if (!foes.length) { this.addLog('Aucune cible dans la croix !'); success = false; break; }
          foes.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          });
          this._checkGameOver();
          break;
        }
        // Onys W — Déchireuse : ennemis adjacents (diagonales comprises), dégâts + ralentissement
        // 2 PM ; avec plus de 50 Rage, consomme 50 Rage et les étourdit aussi
        if (spell.onysW) {
          const foes = this._getEnemies(caster.playerIdx).filter(e =>
            e.isAlive && e.position && this._chebyshev(caster.position, e.position) <= 1);
          if (!foes.length) { this.addLog('Aucun ennemi adjacent !'); success = false; break; }
          const enraged = caster.currentMana > 50;
          if (enraged) {
            caster.currentMana -= 50;
            this.addLog(`${caster.name} → ${spell.name} : −50 rage, étourdissement !`);
          }
          foes.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          });
          const effects = [{ type: 'slow', pmReduction: 2, turns: 1 }];
          if (enraged) effects.push({ type: 'stun', turns: 1 });
          this._applySpellEffects({ effects }, foes);
          this._checkGameOver();
          break;
        }
        // Onys R — Folie de rage : Rage à 100, +50 AD, +1 PM (dès ce tour), +300 HP max (2 tours)
        if (spell.onysR) {
          if (caster.onysRBonus) this._onysREnd(caster);
          caster.onysRBonus = { ad: 50, pm: 1, hp: 300 };
          caster.onysRTurns = 2;
          caster.ad += 50;
          caster.pm += 1;
          caster.maxHP += 300;
          caster.currentHP += 300;
          this.movementLeft += 1;
          caster.currentMana = caster.maxMana;
          this.addLog(`${caster.name} → ${spell.name} : rage au maximum, +50 AD, +1 PM, +300 HP max (2 tours)`);
          break;
        }
        // Hornet R — Tisse-tempête : zone autour et vol de PM
        if (spell.id === 'hornet_r') {
          const hit = this._getEnemies(caster.playerIdx).filter(e =>
            this._manhattan(caster.position, e.position) <= 1
          );
          if (!hit.length) { this.addLog('Aucun ennemi adjacent !'); success = false; break; }
          hit.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            if (e.isAlive) {
              e.statusEffects = e.statusEffects || [];
              e.statusEffects.push({ type: 'slow', pmReduction: 3, turns: 1 });
              this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP, −3 PM`);
            } else {
              this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
            }
          });
          caster.hornetDidNotUsePMThisTurn = false;
          this._checkGameOver();
          break;
        }

        const hit = spell.targetAll
          ? this._getEnemies(caster.playerIdx)
          : spell.adjacentHit
            ? this._getEnemies(caster.playerIdx).filter(e => this._chebyshev(caster.position, e.position) <= 1)
            : this._getEnemies(caster.playerIdx).filter(e => this._manhattan(caster.position, e.position) <= spell.range);
        if (!hit.length) { this.addLog('Aucune cible à portée !'); success = false; break; }
        hit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        });
        this._applySpellEffects(spell, hit);
        if (caster.passive === 'electro_passive') { caster.ap += 5 * hit.length; this.addLog(`${caster.name} — Passif : +${5 * hit.length} AP`); }
        break;
      }
      case 'dash_to_enemy': {
        const enemy = target?.hero;
        if (!enemy || enemy.playerIdx === caster.playerIdx) { success = false; break; }
        const freeAdj = this._getAdjacentFreeCells(enemy.position, caster);
        if (!freeAdj.length) { this.addLog('Aucune case libre autour de la cible !'); success = false; break; }
        // Move to the closest free adjacent cell (orthogonal, closest to caster)
        const dest = freeAdj.reduce((best, c) =>
          this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best
        );
        caster.position = dest;
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        const dmgW = this._calcSpellDmg(caster, spell, enemy);
        this._applySpellDamage(caster, spell, enemy, dmgW);
        this.addLog(`${caster.name} → ${spell.name} → ${enemy.name}: −${dmgW} HP`);
        this._applySpellEffects(spell, [enemy]);
        if (caster.passive === 'electro_passive') { caster.ap += 5; this.addLog(`${caster.name} — Passif : +5 AP`); }
        break;
      }
      case 'velna_q': {
        const { x: vqx, y: vqy } = target;
        const vqdx = vqx - caster.position.x, vqdy = vqy - caster.position.y;
        if ((vqdx !== 0 && vqdy !== 0) || (vqdx === 0 && vqdy === 0)) {
          this.addLog('Direction orthogonale requise !'); success = false; break;
        }
        const vqstep = Math.abs(vqdx) + Math.abs(vqdy);
        if (vqstep < 1 || vqstep > 2) { this.addLog('Portée 1–2 cases !'); success = false; break; }
        if (this._wallFor(vqx, vqy, caster) || this.getHeroAt(vqx, vqy)) { this.addLog('Case bloquée !'); success = false; break; }
        const udx = Math.sign(vqdx), udy = Math.sign(vqdy);
        if (vqstep === 2 && (this._wallFor(caster.position.x + udx, caster.position.y + udy, caster)
            || this.getHeroAt(caster.position.x + udx, caster.position.y + udy))) {
          this.addLog('Case bloquée !'); success = false; break;
        }
        caster.position = { x: vqx, y: vqy };
        this._checkTrap(caster);
        this._feninoRCheckAdjacent(caster);
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this.addLog(`${caster.name} → ${spell.name} : dash en (${vqx},${vqy})`);
        // Dégâts 20+0,8×AP aux ennemis à 1–3 cases dans la direction du dash (patch 1.3 : 1–5 → 1–3,
        // la zone 1-3-5-3-1 couvre désormais les cases 4 à 8)
        const _vqLineDmgAP = this._effectiveAP(caster);
        let _vqLineHit = 0;
        for (let _s = 1; _s <= 3; _s++) {
          const lx = vqx + udx * _s, ly = vqy + udy * _s;
          if (lx < 0 || lx >= MAP_SIZE || ly < 0 || ly >= MAP_SIZE) break;
          const le = this.getHeroAt(lx, ly);
          if (le && le.playerIdx !== caster.playerIdx && le.isAlive) {
            const _lineDmg = this._reduceDmg(Math.floor(20 + 0.8 * _vqLineDmgAP), 'magical', le);
            this._applyDamage(le, _lineDmg, caster, 'magical');
            this.addLog(`${caster.name} → ${spell.name} → ${le.name}: −${_lineDmg} HP (ligne)`);
            _vqLineHit++;
          }
        }
        if (_vqLineHit > 0) {
          const _lineMana = _vqLineHit * 30;
          caster.currentMana = Math.min(caster.maxMana, caster.currentMana + _lineMana);
          this.addLog(`${caster.name} — Saut lumineux : +${_lineMana} mana (ligne)`);
        }
        // Zone 1-3-5-3-1 centrée à 6 cases dans la direction du dash (cases 4 à 8)
        const zcx = vqx + udx * 6, zcy = vqy + udy * 6;
        const vqZone = this._diamondCells(zcx, zcy, 2).filter(c =>
          c.x >= 0 && c.x < MAP_SIZE && c.y >= 0 && c.y < MAP_SIZE && !isWall(c.x, c.y)
        );
        const vqHit = this._getEnemies(caster.playerIdx).filter(e =>
          e.position && vqZone.some(c => c.x === e.position.x && c.y === e.position.y)
        );
        if (vqHit.length) {
          vqHit.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          });
          const manaRefund = vqHit.length * 30;
          caster.currentMana = Math.min(caster.maxMana, caster.currentMana + manaRefund);
          this.addLog(`${caster.name} — Saut lumineux : +${manaRefund} mana`);
        } else {
          this.addLog(`${caster.name} — Saut lumineux : aucune cible dans la zone`);
        }
        this._checkGameOver();
        break;
      }
      case 'velna_w': {
        const { x: vwx, y: vwy } = target;
        const vwdx = vwx - caster.position.x, vwdy = vwy - caster.position.y;
        if ((vwdx !== 0 && vwdy !== 0) || (vwdx === 0 && vwdy === 0)) {
          this.addLog('Direction orthogonale requise !'); success = false; break;
        }
        if (Math.abs(vwdx) + Math.abs(vwdy) !== spell.range) {
          this.addLog(`Portée exacte ${spell.range} requise !`); success = false; break;
        }
        const vperpDx = vwdy !== 0 ? 1 : 0, vperpDy = vwdx !== 0 ? 1 : 0;
        const vwCells = [];
        for (let off = -1; off <= 1; off++) {
          const cx = vwx + vperpDx * off, cy = vwy + vperpDy * off;
          if (cx >= 0 && cx < MAP_SIZE && cy >= 0 && cy < MAP_SIZE && !isWall(cx, cy))
            vwCells.push({ x: cx, y: cy });
        }
        const vwHit = this._getEnemies(caster.playerIdx).filter(e =>
          e.position && vwCells.some(c => c.x === e.position.x && c.y === e.position.y)
        );
        if (!vwHit.length) { this.addLog('Aucune cible dans la zone !'); success = false; break; }
        vwHit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        });
        this._applySpellEffects(spell, vwHit);
        this._checkGameOver();
        break;
      }
      case 'velna_r': {
        const { x: vrx, y: vry } = target;
        const vrdx = vrx - caster.position.x, vrdy = vry - caster.position.y;
        if ((vrdx !== 0 && vrdy !== 0) || (vrdx === 0 && vrdy === 0)) {
          this.addLog('Direction orthogonale requise !'); success = false; break;
        }
        const vrudx = Math.sign(vrdx), vrudy = Math.sign(vrdy);
        const vrHit = [];
        for (let step = 1; step < MAP_SIZE; step++) {
          const cx = caster.position.x + vrudx * step, cy = caster.position.y + vrudy * step;
          if (cx < 0 || cx >= MAP_SIZE || cy < 0 || cy >= MAP_SIZE) break;
          const e = this.getHeroAt(cx, cy);
          if (e && e.playerIdx !== caster.playerIdx) vrHit.push(e);
        }
        if (!vrHit.length) { this.addLog('Aucune cible sur la ligne !'); success = false; break; }
        vrHit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
        });
        this._checkGameOver();
        break;
      }
      case 'egnamita_w': {
        const { x: ewx, y: ewy } = target;
        if (!this._hasLineOfSight(caster.position, { x: ewx, y: ewy })) {
          this.addLog('Ligne de vue bloquée !'); success = false; break;
        }
        const ewHit = this._getEnemies(caster.playerIdx).filter(e =>
          e.position && Math.abs(e.position.x - ewx) + Math.abs(e.position.y - ewy) <= 2
        );
        if (!ewHit.length) { this.addLog('Aucune cible dans la zone !'); success = false; break; }
        const ewDotDmg = Math.floor(20 + 0.2 * this._effectiveAP(caster));
        ewHit.forEach(e => {
          const dmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, dmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          if (e.isAlive) {
            e.dots = (e.dots || []);
            e.dots.push({ dmgPerTurn: ewDotDmg, type: 'magical', turns: 3, caster, label: 'Instinct Brûlant' });
            this.addLog(`${e.name} — DOT : −${ewDotDmg}/tour (3 tours)`);
          }
        });
        break;
      }
      case 'fenino_q': {
        const ally = target?.hero;
        if (!ally || ally.playerIdx !== caster.playerIdx || ally === caster) { success = false; break; }
        const fqAdj = this._getAdjacentFreeCells(ally.position, caster);
        if (!fqAdj.length) { this.addLog('Aucune case libre autour de l\'allié !'); success = false; break; }
        const fqDest = fqAdj.reduce((best, c) =>
          this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best
        );
        caster.position = fqDest;
        this._checkTrap(caster);
        this._feninoRCheckAdjacent(caster);
        if (caster.passive === 'fenino_passive') { this.movementLeft = Math.min(caster.pm, this.movementLeft + 1); this.addLog(`${caster.name} — Passif : +1 PM`); }
        const fqHeal = Math.floor((spell.healBase || 0) + this._effectiveAP(caster) * (spell.healApRatio || 0));
        const fqHealFinal = Math.floor(fqHeal * (1 + (ally.healEfficiency || 0) / 100) * (ally.hemorrhageTurns > 0 ? 0.5 : 1));
        ally.currentHP = Math.min(ally.maxHP, ally.currentHP + fqHealFinal);
        this.addLog(`${caster.name} → ${spell.name} → ${ally.name} : +${fqHealFinal} HP`);
        break;
      }
      case 'fenino_w': {
        const fwEnemy = target?.hero;
        if (!fwEnemy || fwEnemy.playerIdx === caster.playerIdx) { success = false; break; }
        const fwAdj = this._getAdjacentFreeCells(fwEnemy.position, caster);
        if (!fwAdj.length) { this.addLog('Aucune case libre autour de la cible !'); success = false; break; }
        const fwDest = fwAdj.reduce((best, c) =>
          this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best
        );
        caster.position = fwDest;
        this._checkTrap(caster);
        this._feninoRCheckAdjacent(caster);
        if (caster.passive === 'fenino_passive') { this.movementLeft = Math.min(caster.pm, this.movementLeft + 1); this.addLog(`${caster.name} — Passif : +1 PM`); }
        const fwDmg = this._calcSpellDmg(caster, spell, fwEnemy);
        this._applySpellDamage(caster, spell, fwEnemy, fwDmg);
        this.addLog(`${caster.name} → ${spell.name} → ${fwEnemy.name}: −${fwDmg} HP`);
        this._applySpellEffects(spell, [fwEnemy]);
        break;
      }
      case 'dash_behind_enemy': {
        const enemy = target?.hero;
        if (!enemy || enemy.playerIdx === caster.playerIdx) { success = false; break; }
        const rdx = enemy.position.x - caster.position.x;
        const rdy = enemy.position.y - caster.position.y;
        if (rdx !== 0 && rdy !== 0) { this.addLog('Sort en ligne droite uniquement !'); success = false; break; }
        if (Math.abs(rdx) + Math.abs(rdy) > spell.range) { this.addLog('Hors de portée !'); success = false; break; }
        const ddx = Math.sign(rdx), ddy = Math.sign(rdy);
        const bx = enemy.position.x + ddx, by = enemy.position.y + ddy;
        let dest;
        if (!this._wallFor(bx, by, caster) && !this.getHeroAt(bx, by)) {
          dest = { x: bx, y: by };
        } else {
          const freeAdj = this._getAdjacentFreeCells(enemy.position, caster);
          if (!freeAdj.length) { this.addLog('Aucune case libre autour de la cible !'); success = false; break; }
          dest = freeAdj.reduce((best, c) =>
            (Math.abs(c.x - bx) + Math.abs(c.y - by)) < (Math.abs(best.x - bx) + Math.abs(best.y - by)) ? c : best
          );
        }
        caster.position = dest;
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this._checkTrap(caster);
        const physRaw = Math.floor(spell.baseDamage + caster.ad * (spell.adRatio || 0));
        const physDmg = this._reduceDmg(physRaw, 'physical', enemy, caster.armorPenPct || 0);
        this._applySpellDamage(caster, spell, enemy, physDmg);
        if (enemy.isAlive) {
          const rawDmg = Math.floor((spell.rawBase || 0) + this._effectiveAP(caster) * (spell.rawApRatio || 0) + caster.ad * (spell.rawAdRatio || 0));
          if (rawDmg > 0) this._applyDamage(enemy, rawDmg, caster, 'raw');
          this.addLog(`${caster.name} → ${spell.name} → ${enemy.name}: −${physDmg} phys + −${rawDmg} bruts`);
        } else {
          this.addLog(`${caster.name} → ${spell.name} → ${enemy.name}: −${physDmg} phys`);
        }
        this._applySpellEffects(spell, [enemy]);
        break;
      }
      case 'lame_eau': {
        const { x, y } = target;
        const rdx = x - caster.position.x, rdy = y - caster.position.y;
        if (rdx !== 0 && rdy !== 0) { this.addLog('Lame d\'eau : direction orthogonale requise !'); success = false; break; }
        if (Math.abs(rdx) + Math.abs(rdy) !== 2) { this.addLog('Lame d\'eau : portée exacte 2 requise !'); success = false; break; }
        const _leZone = {
          cx: x, cy: y,
          dx: Math.sign(rdx), dy: Math.sign(rdy),
          turnsLeft: 3,
          baseDamage: spell.baseDamage,
          adRatio: spell.adRatio,
          caster,
          playerIdx: caster.playerIdx,
          damagedThisTurn: new Set()
        };
        this.lameEauZones.push(_leZone);
        // Dégâts immédiats à la pose
        this._applyLameEauDamage(_leZone);
        this.addLog(`${caster.name} → Lame d'eau lancée en (${x},${y}) — 3 tours !`);
        break;
      }
      case 'diamond_zone': {
        const { x, y } = target;
        if (!spell.ignoresLoS && !this._hasLineOfSight(caster.position, { x, y })) {
          this.addLog('Ligne de vue bloquée !'); success = false; break;
        }
        const sz = spell.zone?.size ?? 2;
        // Anastasia — Barrière Protectrice / Gabriel — Bénédiction : bouclier sur les alliés dans la zone
        if (spell.allyShield) {
          const alliesInZone = this._getAllies(caster.playerIdx).filter(a =>
            a.position && Math.abs(a.position.x - x) + Math.abs(a.position.y - y) <= sz
          );
          const enemiesInZone = this._getEnemies(caster.playerIdx).filter(e =>
            e.position && Math.abs(e.position.x - x) + Math.abs(e.position.y - y) <= sz
          );
          if (!alliesInZone.length && !enemiesInZone.length) { this.addLog('Aucune cible dans la zone !'); success = false; break; }
          if (alliesInZone.length) {
            const _echoShieldBonus2 = this._consumeEchoCharges(caster);
            const _shieldBase2 = Math.floor((spell.shieldBase || 0) + this._effectiveAP(caster) * (spell.shieldAPRatio || 0)) + _echoShieldBonus2;
            alliesInZone.forEach(a => {
              const shieldVal = Math.floor(_shieldBase2 * (1 + (a.healEfficiency || 0) / 100));
              a.shield = Math.max(a.shield, shieldVal);
              a.shieldTurnsLeft = spell.shieldTurns || 3;
              this.addLog(`${caster.name} → ${spell.name} → ${a.name}: bouclier +${shieldVal} (${spell.shieldTurns || 3} tours)${_echoShieldBonus2 > 0 ? ` (+${_echoShieldBonus2} Écho)` : ''}`);
            });
            // Rune 8 — Assistant Magique : se déclenche si au moins un allié (hors caster) est bouclié
            if (caster.runeId === 'assistant_magique' && !(caster.runeCd > 0)) {
              const _r8Targets = alliesInZone.filter(a => a !== caster);
              if (_r8Targets.length > 0) {
                _r8Targets.forEach(a => {
                  const _r8Shield = Math.floor((80 + 0.5 * this._effectiveAP(caster)) * (1 + (a.healEfficiency || 0) / 100));
                  a.shield = (a.shield || 0) + _r8Shield;
                  a.shieldTurnsLeft = Math.max(a.shieldTurnsLeft || 0, 3);
                  this.stats.addShield(caster.id, _r8Shield);
                  this.addLog(`${caster.name} — Assistant Magique : ${a.name} +${_r8Shield} bouclier (3 tours)`);
                });
                caster.runeCd = 4;
              }
            }
          }
        }
        const hit = this._getEnemies(caster.playerIdx).filter(e =>
          Math.abs(e.position.x - x) + Math.abs(e.position.y - y) <= sz
        );
        if (hit.length && spell.damageType) {
          hit.forEach(e => {
            const dmg = this._calcSpellDmg(caster, spell, e);
            this._applySpellDamage(caster, spell, e, dmg);
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${dmg} HP`);
          });
          if (caster.passive === 'electro_passive') { caster.ap += 5 * hit.length; this.addLog(`${caster.name} — Passif : +${5 * hit.length} AP`); }
        } else if (hit.length) {
          this.addLog(`${caster.name} → ${spell.name} (${hit.map(e => e.name).join(', ')})`);
        }
        if (hit.length || spell.allyShield) this._applySpellEffects(spell, hit);
        // Gabriel — Parole Divine (patch 1.3) : tous les ennemis de la zone sont immobilisés (root)
        if (spell.id === 'gabriel_w') {
          hit.forEach(e => {
            // Correctif de plantage : un ennemi tué par les dégâts du sort n'a plus de position
            // (l'ancien code levait une erreur ici) — il ne reçoit simplement pas le debuff.
            if (!e.isAlive || !e.position) return;
            if (!e.debuffContributors) e.debuffContributors = {};
            e.debuffContributors[caster.id] = this.globalTurn;
            e.rootTurns = Math.max(e.rootTurns || 0, 1);
            this.addLog(`${e.name} — Parole Divine : immobilisé (1 tour)`);
            if (caster.runeId === 'retour_de_baton' && !(caster.runeCd > 0)) {
              caster.armor += 20; caster.mr += 20;
              caster._r13Active = true; caster._r13TurnsLeft = 2; caster.runeCd = 5;
              this.addLog(`${caster.name} — Retour de Bâton : +20% Armure +20% RM (2 tours)`);
            }
          });
        }
        // Cupidon R — L'amour fou : crée une zone de déplacement aléatoire
        if (spell.id === 'cupidon_r') {
          const amourZone = {
            cx: x, cy: y, size: sz, turnsLeft: 4, caster,
            cellsEntered: new Set()  // track which heroes entered this turn
          };
          this.amourFouZones.push(amourZone);
          this.addLog(`${caster.name} → ${spell.name} : zone créée (les ennemis seront déplacés aléatoirement)`);
        }
        // Taarav Q (1.7.0) : la boule de vent reste sur la case visée
        if (spell.taaravBall) {
          caster.taaravBall = { x, y };
          this.addLog(`${caster.name} → ${spell.name} : boule de vent en (${x},${y})`);
        }
        // Nejir Q (1.7.0) : la lance reste plantée ; bouclier aux alliés à ≤ 5 cases de la lance
        if (spell.nejirQ) {
          caster.nejirLance = { x, y };
          const base = Math.floor(spell.shieldBase + caster.ad * spell.shieldAdRatio);
          this._getAllies(caster.playerIdx).filter(a =>
            a.isAlive && a.position && this._manhattan(a.position, { x, y }) <= 5
          ).forEach(a => {
            const val = Math.floor(base * (1 + (a.healEfficiency || 0) / 100));
            a.shield = Math.max(a.shield || 0, val);
            a.shieldTurnsLeft = Math.max(a.shieldTurnsLeft || 0, spell.shieldTurns);
            this.stats.addShield(caster.id, val);
            this.addLog(`${caster.name} → ${spell.name} → ${a.name}: bouclier +${val} (${spell.shieldTurns} tours)`);
          });
        }
        // Penelope W (1.7.0) : les ennemis touchés sont attirés de N cases vers la lanceuse
        if (spell.pullToCaster && caster.position) {
          hit.forEach(e => {
            if (!e.isAlive || !e.position || !caster.position) return;
            if (this._pullToward(e, caster.position.x, caster.position.y, spell.pullToCaster) > 0) {
              this.addLog(`${e.name} attiré vers (${e.position.x},${e.position.y})`);
              this._checkTrap(e);
              if (e.isAlive && e.roleId === 'roam') this._checkBrownCollection(e);
            }
          });
        }
        break;
      }
      case 'place_glyph': {
        const { x: gx, y: gy } = target;
        if (!spell.ignoresLoS && !this._hasLineOfSight(caster.position, { x: gx, y: gy })) {
          this.addLog('Ligne de vue bloquée !'); success = false; break;
        }
        const glyphSize  = spell.glyphZoneSize ?? 2;
        const glyphCells = this._diamondCells(gx, gy, glyphSize);
        if (spell.glyphType === 'pain') {
          this.glyphs.push({ type: 'pain', centerX: gx, centerY: gy, cells: glyphCells,
            turnsLeft: 3, playerIdx: caster.playerIdx, ownerHero: caster,
            baseDamage: spell.baseDamage, apRatio: spell.apRatio, damageType: spell.damageType });
          this.addLog(`${caster.name} → ${spell.name} posée`);
        } else if (spell.glyphType === 'ultimate') {
          this.glyphs = this.glyphs.filter(g => !(g.type === 'ultimate' && g.ownerHero === caster));
          this.glyphs.push({ type: 'ultimate', centerX: gx, centerY: gy, cells: glyphCells,
            turnsLeft: -1, shallahTurnsLeft: 2, playerIdx: caster.playerIdx, ownerHero: caster,
            baseDamage: spell.baseDamage, apRatio: spell.apRatio });
          this.addLog(`${caster.name} → ${spell.name} posée`);
          // Attirer les ennemis à ≤6 cases (manhattan) vers le glyphe ultime
          const _ultInGlyph = e => glyphCells.some(c => c.x === e.position.x && c.y === e.position.y);
          this._getEnemies(caster.playerIdx).filter(e =>
            e.isAlive && e.position && this._manhattan({ x: gx, y: gy }, e.position) <= 6 && !_ultInGlyph(e)
          ).forEach(e => {
            // Avancer vers le centre case par case jusqu'à entrer dans le glyphe
            for (let _step = 0; _step < 6; _step++) {
              // Correctif de plantage : ennemi mort pendant l'attraction d'un autre → ignoré
              if (!e.position) break;
              const dx = gx - e.position.x, dy = gy - e.position.y;
              if (dx === 0 && dy === 0) break;
              const mdx = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
              const mdy = mdx === 0 ? Math.sign(dy) : 0;
              const nx = e.position.x + mdx, ny = e.position.y + mdy;
              if (this._wallFor(nx, ny, e) || this.getHeroAt(nx, ny)) break;
              e.position = { x: nx, y: ny };
              if (_ultInGlyph(e)) {
                this.addLog(`${e.name} — Glyphe Ultime : attiré en (${nx},${ny})`);
                this._checkTrap(e);
                break;
              }
            }
          });
        }
        break;
      }
      case 'wind_glyph': {
        const { x: wx, y: wy } = target;
        const zSize     = spell.glyphZoneSize ?? 1;
        const zoneCells = this._diamondCells(wx, wy, zSize);
        const enemies   = this._getEnemies(caster.playerIdx).filter(e =>
          e.position && zoneCells.some(c => c.x === e.position.x && c.y === e.position.y)
        );
        if (!enemies.length) { this.addLog('Aucun ennemi dans la zone !'); success = false; break; }
        const chosenDir = (target.dx !== undefined && target.dy !== undefined) ? { dx: target.dx, dy: target.dy } : null;
        const myGlyphs = this.glyphs.filter(g => g.playerIdx === caster.playerIdx && g.type === 'pain');
        enemies.forEach(enemy => {
          // Correctif de plantage : un ennemi tué pendant la poussée d'un autre (piège...) n'a
          // plus de position — il n'est pas repoussé
          if (!enemy.position) return;
          let pushDir;
          if (chosenDir) {
            pushDir = chosenDir;
          } else if (myGlyphs.length > 0) {
            const nearest = myGlyphs.reduce((best, g) =>
              this._manhattan(enemy.position, { x: g.centerX, y: g.centerY }) <
              this._manhattan(enemy.position, { x: best.centerX, y: best.centerY }) ? g : best
            );
            const dx = nearest.centerX - enemy.position.x, dy = nearest.centerY - enemy.position.y;
            pushDir = Math.abs(dx) >= Math.abs(dy) ? { dx: dx > 0 ? 1 : -1, dy: 0 } : { dx: 0, dy: dy > 0 ? 1 : -1 };
          } else {
            const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
            pushDir = dirs[Math.floor(this.rng.next() * 4)];
          }
          const nx = enemy.position.x + pushDir.dx, ny = enemy.position.y + pushDir.dy;
          if (!this._wallFor(nx, ny, enemy) && !this.getHeroAt(nx, ny)) {
            enemy.position = { x: nx, y: ny };
            this.addLog(`${enemy.name} repoussé vers (${nx},${ny})`);
            this._checkTrap(enemy);
            if (enemy.roleId === 'roam') this._checkBrownCollection(enemy);
          }
        });
        this.addLog(`${caster.name} → ${spell.name}`);
        break;
      }
      case 'noyala_q': {
        const { x: qx, y: qy } = target;
        if (this._wallFor(qx, qy, caster)) { this.addLog('Case invalide !'); success = false; break; }
        if (this.getHeroAt(qx, qy)) { this.addLog('Case occupée !'); success = false; break; }
        if (this.noyalaWolves.some(w => w.x === qx && w.y === qy)) { this.addLog('Un loup est déjà là !'); success = false; break; }
        // Patch 1.4.0 : nombre de loups limité (par Noyala)
        if (spell.maxWolves && this.noyalaWolves.filter(w => w.ownerInstanceId === caster.instanceId).length >= spell.maxWolves) {
          this.addLog(`Déjà ${spell.maxWolves} loups !`); success = false; break;
        }
        if (this._manhattan(caster.position, {x: qx, y: qy}) > spell.range) { this.addLog('Hors de portée !'); success = false; break; }
        this.noyalaWolves.push({
          x: qx, y: qy, hp: 100, maxHp: 100,
          pmLeft: caster.pm, pm: caster.pm,
          ownerInstanceId: caster.instanceId,
          playerIdx: caster.playerIdx,
          baseDamage: spell.baseDamage,
          adRatio: spell.adRatio,
          id: `wolf_${this.globalTurn}_${this.rng.next().toString(36).substring(2,6)}`
        });
        this.addLog(`${caster.name} → ${spell.name} : loup invoqué en (${qx},${qy})`);
        break;
      }
      case 'noyala_r': {
        const { x: rx, y: ry } = target;
        const wolf = this.noyalaWolves.find(w => w.x === rx && w.y === ry && w.ownerInstanceId === caster.instanceId);
        if (!wolf) { this.addLog('Aucun loup à cet endroit !'); success = false; break; }
        const oldCasterPos = { ...caster.position };
        caster.position = { x: wolf.x, y: wolf.y };
        wolf.x = oldCasterPos.x; wolf.y = oldCasterPos.y;
        caster.noyalaRUsedThisTurn = true;
        this.addLog(`${caster.name} → ${spell.name} : échange de position avec un loup !`);
        this._checkTrap(caster);
        this._checkBrownCollection(caster);
        // Le loup arrive à l'ancienne place de Noyala : il explose s'il y a des ennemis à côté
        this._wolfBite(wolf);
        break;
      }
      case 'sylvia_q': {
        // Dash sur un arbre : consommer l'arbre + auto-attaques supplémentaires (bonusAA, 2 depuis 1.4.0)
        const { x: sqx, y: sqy } = target;
        const sqIdx = this.sylviaTrees.findIndex(t => t.x === sqx && t.y === sqy);
        if (sqIdx === -1) { this.addLog('Aucun arbre à cette case !'); success = false; break; }
        const sqOcc = this.getHeroAt(sqx, sqy);
        if (sqOcc && sqOcc !== caster) { this.addLog('Case occupée !'); success = false; break; }
        caster.position = { x: sqx, y: sqy };
        this._checkSylviaTree(caster); // passif : consomme l'arbre, soin 25%, sylviaAABonusActive
        const _sqAA = spell.bonusAA || 1;
        this.autoAttacksAllowed += _sqAA;   // AA propres au Sort 1
        this._checkTrap(caster);
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this.addLog(`${caster.name} → ${spell.name} : +${_sqAA} AA`);
        break;
      }
      case 'sylvia_w': {
        const swEnemy = target?.hero;
        if (!swEnemy || swEnemy.playerIdx === caster.playerIdx) { success = false; break; }
        const swdx = swEnemy.position.x - caster.position.x;
        const swdy = swEnemy.position.y - caster.position.y;
        if ((swdx !== 0 && swdy !== 0) || Math.abs(swdx) + Math.abs(swdy) > spell.range) {
          this.addLog('Flèche de recul : cible en ligne droite requise !'); success = false; break;
        }
        const swPushDx = Math.sign(swdx), swPushDy = Math.sign(swdy);
        let swPx = swEnemy.position.x, swPy = swEnemy.position.y;
        for (let step = 1; step <= 4; step++) {
          const nx = swPx + swPushDx, ny = swPy + swPushDy;
          if (this._wallFor(nx, ny, swEnemy) || this.getHeroAt(nx, ny)) break;
          swPx = nx; swPy = ny;
        }
        swEnemy.position = { x: swPx, y: swPy };
        this.addLog(`${caster.name} → ${spell.name} → ${swEnemy.name} poussé en (${swPx},${swPy})`);
        const swDmg = this._calcSpellDmg(caster, spell, swEnemy);
        this._applySpellDamage(caster, spell, swEnemy, swDmg);
        this.addLog(`${caster.name} → ${spell.name} → ${swEnemy.name}: −${swDmg} HP`);
        this._applySpellEffects(spell, [swEnemy]);
        this._checkTrap(swEnemy);
        this._checkBombZone(swEnemy);
        this._checkGameOver();
        break;
      }
      case 'maahes_q': {
        const { x: mqx, y: mqy } = target;
        const mqdx = mqx - caster.position.x, mqdy = mqy - caster.position.y;
        if ((mqdx !== 0 && mqdy !== 0) || Math.abs(mqdx) + Math.abs(mqdy) !== 1) {
          this.addLog('Tranchée du Nil : case adjacente orthogonale requise !'); success = false; break;
        }
        const mqOccupant = this.getHeroAt(mqx, mqy);
        if (this._wallFor(mqx, mqy, caster) || (mqOccupant && mqOccupant !== caster)) {
          this.addLog('Case bloquée !'); success = false; break;
        }
        caster.position = { x: mqx, y: mqy };
        this._checkTrap(caster);
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        this.addLog(`${caster.name} → ${spell.name} : dash en (${mqx},${mqy})`);
        // Dégâts aux 4 voisins orthogonaux
        const mqDirs4 = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        mqDirs4.forEach(({dx, dy}) => {
          const nx = mqx + dx, ny = mqy + dy;
          if (nx < 0 || nx >= MAP_SIZE || ny < 0 || ny >= MAP_SIZE) return;
          const e = this.getHeroAt(nx, ny);
          if (!e || e.playerIdx === caster.playerIdx || !e.isAlive) return;
          const mqDmg = this._calcSpellDmg(caster, spell, e);
          this._applySpellDamage(caster, spell, e, mqDmg);
          this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${mqDmg} HP`);
          // Lion divin : cible a plus de HP max que Maahes → dégâts bruts supplémentaires
          if (e.isAlive && e.maxHP > caster.maxHP) {
            const mqRawBonus = Math.floor(0.3 * caster.ad);
            this._applyDamage(e, mqRawBonus, caster, 'raw');
            this.addLog(`${caster.name} → ${spell.name} → ${e.name}: −${mqRawBonus} bruts (Lion divin)`);
          }
        });
        this._checkGameOver();
        break;
      }
      case 'maahes_r': {
        const mrEnemy = target?.hero;
        if (!mrEnemy || mrEnemy.playerIdx === caster.playerIdx || !mrEnemy.isAlive) {
          success = false; break;
        }
        // Validation : en ligne orthogonale, ≤3 cases
        const mrdx = mrEnemy.position.x - caster.position.x;
        const mrdy = mrEnemy.position.y - caster.position.y;
        if ((mrdx !== 0 && mrdy !== 0) || (mrdx === 0 && mrdy === 0) || Math.abs(mrdx) + Math.abs(mrdy) > spell.range) {
          this.addLog('L\'art de la guerre : cible en ligne droite (max 3 cases) !'); success = false; break;
        }
        // Une fois par cible
        if (caster.maahesRTargetsHit[mrEnemy.instanceId]) {
          this.addLog(`${caster.name} → ${spell.name} : ${mrEnemy.name} déjà ciblé ce tour !`); success = false; break;
        }
        // Case libre adjacente pour le dash
        const mrFreeAdj = this._getAdjacentFreeCells(mrEnemy.position, caster);
        if (!mrFreeAdj.length) { this.addLog('Aucune case libre autour de la cible !'); success = false; break; }
        const mrDest = mrFreeAdj.reduce((best, c) =>
          this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best
        );
        caster.position = mrDest;
        this._checkTrap(caster);
        if (caster.roleId === 'roam') this._checkBrownCollection(caster);
        // Dégâts avec multiplicateur : 1er=×1, 2e=×1.25, 3e=×1.5, 4e=×1.75
        const mrUsesBefore = typeof this.spellsUsed[spell.id] === 'number' ? this.spellsUsed[spell.id] : 0;
        const mrMult = 1 + mrUsesBefore * 0.5;
        const mrBaseDmg = this._calcSpellDmg(caster, spell, mrEnemy);
        const mrFinalDmg = Math.floor(mrBaseDmg * mrMult);
        this._applySpellDamage(caster, spell, mrEnemy, mrFinalDmg);
        this.addLog(`${caster.name} → ${spell.name} → ${mrEnemy.name}: −${mrFinalDmg} HP (×${mrMult.toFixed(2)})`);
        caster.maahesRTargetsHit[mrEnemy.instanceId] = true;
        this._checkGameOver();
        break;
      }
      case 'solo_recall': {
        if (caster.soloRecallActive) {
          // Réactivation : retour au point de spawn
          const sp = caster.spawnPosition;
          if (!sp) { this.addLog('Position de départ inconnue !'); success = false; break; }
          let finalDest = sp;
          if (this.getHeroAt(sp.x, sp.y) && this.getHeroAt(sp.x, sp.y) !== caster) {
            const adj = this._getAdjacentFreeCells(sp, caster);
            if (!adj.length) { this.addLog('Case de départ occupée !'); success = false; break; }
            finalDest = adj[0];
          }
          caster.position = { ...finalDest };
          caster.soloRecallActive = false;
          this.addLog(`${caster.name} → ${spell.name} : retour au point de départ`);
        } else {
          // 1er lancer : téléportation adjacente à un allié
          const ally = target?.hero;
          if (!ally || ally.playerIdx !== caster.playerIdx || ally === caster) { success = false; break; }
          const freeAdj = this._getAdjacentFreeCells(ally.position, caster);
          if (!freeAdj.length) { this.addLog('Aucune case libre autour de l\'allié !'); success = false; break; }
          const dest = freeAdj.reduce((best, c) =>
            this._manhattan(caster.position, c) < this._manhattan(caster.position, best) ? c : best
          );
          caster.position = { ...dest };
          caster.soloRecallActive = true;
          this.addLog(`${caster.name} → ${spell.name} → téléportation aux côtés de ${ally.name}`);
        }
        break;
      }
      default: success = false;
    }
    this._spellDmgContext = false;
    const _castPhysSet = this._castPhysTargets;   // lu par le bloc « success » ci-dessous
    this._castPhysTargets = null;
    // Passif d'Aegis : coups mis de côté pendant le sort, jugés sur les positions finales
    this._aegisDeferred = _aegisPrevQueue;
    for (const args of _aegisQueue) {
      if (args[0].isAlive) this._applyDamage(...args);
    }
    if (_aegisQueue.length) this._checkGameOver();

    if (success) {
      // Passif Decigeno (déjà appliqué avant le sort, voir plus haut) : message seulement
      if (_decigenoPm > 0) this.addLog(`${caster.name} — Passif : consume ${_decigenoPm} PM → +${15 * _decigenoPm}% dégâts`);
      // Passif Skjer : si kill pendant ce sort, CD et spellsUsed déjà remis à zéro — ne pas écraser
      const _skjerReset = !!caster._skjerPassiveFired;
      if (_skjerReset) caster._skjerPassiveFired = undefined;
      // CD 0 = pas de rechargement ; sinon réduction normale
      if (!_skjerReset && spell.cooldown > 0) {
        const _hasStunOrRoot = spell.effects?.some(e => e.type === 'stun' || e.type === 'root');
        const _minCd   = spell.cdMin ?? (_hasStunOrRoot ? 2 : 1);
        const _livreCount = caster.items.filter(id => id === 'livre_incantations').length;
        const _effectiveCdRed = (caster.cdReduction || 0) - Math.max(0, _livreCount - 1);
        let _cd = Math.max(_minCd, spell.cooldown - _effectiveCdRed);
        // Sceptre du Malin : -2 CD ultime (index 2)
        if (caster.items.includes('sceptre_du_malin')) {
          const _spellIdx = caster.spells.findIndex(s => s.id === spell.id);
          if (_spellIdx === 2 && _cd > _minCd) _cd = Math.max(_minCd, _cd - 2);
        }
        // Fléau du Chevalier Bleu : -2 CD ultime (index 2)
        if (caster.items.includes('fleau_du_chevalier_bleu')) {
          const _spellIdx = caster.spells.findIndex(s => s.id === spell.id);
          if (_spellIdx === 2 && _cd > _minCd) _cd = Math.max(_minCd, _cd - 2);
        }
        // Blason Glorieux (1.7.0) : −1 CD sur les sorts qui immobilisent (root) ou étourdissent
        if (caster.items.includes('blason_glorieux') && _cd > _minCd
            && (_hasStunOrRoot || ROOT_SPELL_IDS.has(spell.id))) _cd--;
        // Solo Rappel : CD seulement sur le 1er lancer (pas la réactivation)
        if (spell.id === 'solo_recall') {
          if (_isRecallReactivation) {
            // Réactivation : CD continue de tourner, on ne le modifie pas
          } else {
            caster.cooldowns[spell.id] = _cd;
          }
        // Hornet Q — Lance Soyeuse : CD seulement si réactivation (mark consommée)
        } else if (spell.id === 'hornet_q') {
          const targetHero = target?.hero;
          const isReactivation = targetHero && (caster.hornetIsReactivation?.[targetHero.instanceId] || false);
          if (isReactivation) {
            // Consommer la marque et appliquer le CD
            delete caster.hornetHarpoonedTargets[targetHero.instanceId];
            caster.cooldowns[spell.id] = _cd;
          } else {
            // Premier lancement : pas de CD, juste la marque
            caster.cooldowns[spell.id] = 0;
          }
        } else if (this.spellMaxUses(caster, spell) > 1) {
          // Multi-activation : CD seulement au dernier lancer, 0 entre les lancers
          const _usedNow = typeof this.spellsUsed[spell.id] === 'number' ? this.spellsUsed[spell.id] : 0;
          caster.cooldowns[spell.id] = (_usedNow + 1 >= this.spellMaxUses(caster, spell)) ? _cd : 0;
        } else {
          caster.cooldowns[spell.id] = _cd;
        }
      } else {
        caster.cooldowns[spell.id] = 0;
      }
      // Suivi des utilisations (maxUsesPerTurn ou boolean classique) — ignoré si passif Skjer a reset
      if (!_skjerReset) {
        if (spell.maxUsesPerTurn || this.spellMaxUses(caster, spell) > 1) {
          this.spellsUsed[spell.id] = (typeof this.spellsUsed[spell.id] === 'number' ? this.spellsUsed[spell.id] : 0) + 1;
        } else {
          this.spellsUsed[spell.id] = true;
        }
      }
      this.actionsUsed++;
      this.canBuy = false;
      // Épée du Dragon / Nuit du Fléau (1.7.0) : sort à dégâts physiques qui a touché un ennemi
      const _physHit = [...(_castPhysSet || [])];
      if (_physHit.length && caster.items.includes('epee_du_dragon')) {
        caster.spells.slice(0, 2).forEach(sp => { if ((caster.cooldowns[sp.id] || 0) > 0) caster.cooldowns[sp.id]--; });
        this.addLog(`${caster.name} — Épée du Dragon : −1 CD (hors ultime)`);
      }
      if (_physHit.length && caster.items.includes('nuit_du_fleau')) this._fleauProc(caster, _physHit);
      this._onysAddRage(caster, 10);   // Onys (1.7.0) : +10 Rage par sort réussi
      this._recalcDynamicStats(caster);   // Torche Sombre (1.7.0) : bonus d'AP selon les brûlures posées
      // Passif Lumière filante (Velna) : dash → active le bonus ; sort non-dash → consomme le bonus
      if (caster.passive === 'velna_passive') {
        const _velnaDashTypes = ['velna_q'];
        if (_velnaDashTypes.includes(spell.targetType)) {
          caster.velnaLumiereActive = true;
          this.addLog(`${caster.name} — Lumière filante : prochain sort +10% dégâts magiques`);
        } else if (caster.velnaLumiereActive) {
          caster.velnaLumiereActive = false;
        }
      }
      // Passif Ceinture Propulsée : dash → bonus dégâts activé pour le reste du tour
      if (caster.items.includes('ceinture_propulsee') && !caster.ceinturePropulseeThisTurn) {
        const _ceintureDashTypes = ['stealth_dash','dash_to_enemy','dash_to_ally','dash_behind_enemy',
          'fenino_q','fenino_w','faena_w','pibot_w','abyss_w','abyss_r','velna_q','maahes_q','maahes_r','sylvia_q'];
        if (_ceintureDashTypes.includes(spell.targetType)) {
          caster.ceinturePropulseeThisTurn = true;
          this.addLog(`${caster.name} — Ceinture Propulsée : bonus +0,1×AP activé ce tour`);
        }
      }
      // Passif Fléau du Chevalier Bleu : ultime → +1 PM + +2 AA ce tour
      if (caster.items.includes('fleau_du_chevalier_bleu')) {
        const _fleauIdx = caster.spells.findIndex(s => s.id === spell.id);
        if (_fleauIdx === 2) {
          this.movementLeft = Math.min(caster.pm, this.movementLeft + 1);
          this.autoAttacksAllowed += 2;
          this.addLog(`${caster.name} — Fléau du Chevalier Bleu : +1 PM, +2 attaques ce tour`);
        }
      }
      // Passif Chronos : +120 PO par sort lancé (50 avant la 1.6.0)
      if (caster.passive === 'chronos_passive') {
        this._giveGold(caster, 120);
        this.addLog(`${caster.name} — Passif : +120 PO`);
      }
      // Passive : Larme de Mana / Sceptre / Épée — +manaOnSpell maxMana par sort (plafonné)
      if (caster.manaOnSpell > 0 && caster.manaOnSpellGained < caster.manaOnSpellMax) {
        const gain = Math.min(caster.manaOnSpell, caster.manaOnSpellMax - caster.manaOnSpellGained);
        caster.maxMana           += gain;
        caster.manaOnSpellGained += gain;
        // Transformation au cap
        if (caster.manaOnSpellGained >= caster.manaOnSpellMax) {
          if (caster.items.includes('sceptre_de_mana')) this._transformItem(caster, 'sceptre_de_mana', 'sceptre_ange');
          else if (caster.items.includes('epee_de_mana')) this._transformItem(caster, 'epee_de_mana', 'epee_ange');
          else if (caster.items.includes('couronne_de_la_reine')) this._transformItem(caster, 'couronne_de_la_reine', 'diademe_de_la_reine');
        }
      }
      this._checkGameOver();
    } else {
      caster.currentMana += _effectiveManaCost; // refund
      DYN_STAT_KEYS.forEach((k, i) => { caster[k] = _dynSnap[i]; });
      this._toucherMagiqueReady = _prevToucherMagique;
      if (_decigenoPm > 0) {             // sort refusé : PM et bonus rendus
        caster.decigenoDmgPct -= 15 * _decigenoPm;
        this.movementLeft = _decigenoPm;
      }
    }
    this._shieldCutCheck();
    return success;
  }

  getSpellTargets(spell) {
    const hero = this.currentHero;
    if (!hero) return { heroes: [], cells: [], heroesOutOfRange: [] };

    const effRange = spell.range > 0 ? Math.max(1, spell.range + (hero.bonusSpellRange || 0) - (hero.maledictionTurns > 0 ? 3 : 0)) : spell.range;
    // Cases à portée (hors murs). Parcours limité au carré englobant la portée, dans le même
    // ordre que l'original (x puis y croissants) : liste identique, sans balayer les 900 cases.
    const _rangeCells = () => {
      const cells = [];
      const px = hero.position.x, py = hero.position.y;
      const x0 = Math.max(0, px - effRange), x1 = Math.min(MAP_SIZE - 1, px + effRange);
      const y0 = Math.max(0, py - effRange), y1 = Math.min(MAP_SIZE - 1, py + effRange);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          if (!isWall(x, y) && Math.abs(px - x) + Math.abs(py - y) <= effRange)
            cells.push({ x, y });
      return cells;
    };

    switch (spell.targetType) {
      case 'swap_enemy':
      case 'enemy_hero': {
        const all = this._getEnemies(hero.playerIdx);
        if (spell.targetAll) return { heroes: all, heroesOutOfRange: [], cells: [] };
        // Hornet Q — logique spéciale selon si une marque est active
        if (spell.id === 'hornet_q') {
          const hasActiveMarks = Object.values(hero.hornetHarpoonedTargets || {}).some(expiry => expiry > this.globalTurn);
          if (hasActiveMarks) {
            // Réactivation : afficher uniquement la cible marquée (de n'importe où)
            const marked = all.filter(e => (hero.hornetHarpoonedTargets[e.instanceId] || 0) > this.globalTurn);
            return { heroes: marked, heroesOutOfRange: [], cells: [] };
          }
          // 1er lancer : ligne droite uniquement, pas de LoS
          const inLine = all.filter(e => e.position.x === hero.position.x || e.position.y === hero.position.y);
          const lineCells = _rangeCells().filter(c => c.x === hero.position.x || c.y === hero.position.y);
          return {
            heroes:           inLine.filter(e => this._manhattan(hero.position, e.position) <= effRange),
            heroesOutOfRange: inLine.filter(e => this._manhattan(hero.position, e.position) >  effRange),
            cells: lineCells
          };
        }
        let _inRange  = all.filter(e => this._manhattan(hero.position, e.position) <= effRange);
        let _outRange = all.filter(e => this._manhattan(hero.position, e.position) >  effRange);
        if (spell.requiresLine) {
          _inRange  = _inRange.filter(e => e.position.x === hero.position.x || e.position.y === hero.position.y);
          _outRange = _outRange.filter(e => e.position.x === hero.position.x || e.position.y === hero.position.y);
        }
        // LOS : héros hors ligne de vue → anneau rouge (heroesOutOfRange)
        if (!spell.targetAll && !spell.ignoresLoS) {
          const _losOk  = _inRange.filter(e => this._hasLineOfSight(hero.position, e.position));
          const _losKo  = _inRange.filter(e => !this._hasLineOfSight(hero.position, e.position));
          _outRange = [..._outRange, ..._losKo];
          _inRange  = _losOk;
        }
        const _cells = spell.requiresLine
          ? _rangeCells().filter(c => c.x === hero.position.x || c.y === hero.position.y)
          : _rangeCells();
        return { heroes: _inRange, heroesOutOfRange: _outRange, cells: _cells };
      }
      case 'ally_hero': {
        const all = this._getAllies(hero.playerIdx);
        return {
          heroes:           all.filter(a => this._manhattan(hero.position, a.position) <= effRange),
          heroesOutOfRange: all.filter(a => this._manhattan(hero.position, a.position) >  effRange),
          cells: _rangeCells()
        };
      }
      case 'cell':
      case 'zone': {
        let _zc = spell.ignoresLoS ? _rangeCells() : _rangeCells().filter(c => this._hasLineOfSight(hero.position, c));
        if (spell.lineOnly) _zc = _zc.filter(c => c.x === hero.position.x || c.y === hero.position.y);
        return { heroes: [], heroesOutOfRange: [], cells: _zc };
      }
      case 'egnamita_w':
        return { heroes: [], heroesOutOfRange: [], cells: _rangeCells().filter(c => this._hasLineOfSight(hero.position, c)) };
      case 'velna_q': {
        const cells = [];
        const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        dirs.forEach(({dx, dy}) => {
          for (let step = 1; step <= 2; step++) {
            const x = hero.position.x + dx * step, y = hero.position.y + dy * step;
            if (this._wallFor(x, y, hero) || this.getHeroAt(x, y)) break;
            cells.push({ x, y });
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'velna_w': {
        const vwCells = [];
        const dirs4 = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        dirs4.forEach(({dx, dy}) => {
          const tx = hero.position.x + dx * spell.range, ty = hero.position.y + dy * spell.range;
          if (tx < 0 || tx >= MAP_SIZE || ty < 0 || ty >= MAP_SIZE) return;
          const perpDx = dy !== 0 ? 1 : 0, perpDy = dx !== 0 ? 1 : 0;
          for (let off = -1; off <= 1; off++) {
            const cx = tx + perpDx * off, cy = ty + perpDy * off;
            if (cx >= 0 && cx < MAP_SIZE && cy >= 0 && cy < MAP_SIZE && !isWall(cx, cy))
              vwCells.push({ x: cx, y: cy });
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells: vwCells };
      }
      case 'velna_r': {
        const vrCells = [];
        const dirs4r = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        dirs4r.forEach(({dx, dy}) => {
          for (let step = 1; step < MAP_SIZE; step++) {
            const x = hero.position.x + dx * step, y = hero.position.y + dy * step;
            if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE) break;
            vrCells.push({ x, y });
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells: vrCells };
      }
      case 'dash_to_enemy': {
        const all = this._getEnemies(hero.playerIdx);
        let _dtInRange  = all.filter(e => this._manhattan(hero.position, e.position) <= effRange);
        let _dtOutRange = all.filter(e => this._manhattan(hero.position, e.position) >  effRange);
        if (spell.lineOnly) {
          _dtInRange  = _dtInRange.filter(e => e.position.x === hero.position.x || e.position.y === hero.position.y);
          _dtOutRange = _dtOutRange.filter(e => e.position.x === hero.position.x || e.position.y === hero.position.y);
        }
        return { heroes: _dtInRange, heroesOutOfRange: _dtOutRange, cells: _rangeCells() };
      }
      case 'diamond_zone': {
        let _dzc = spell.ignoresLoS ? _rangeCells() : _rangeCells().filter(c => this._hasLineOfSight(hero.position, c));
        // Nejir Q (1.7.0) : en ligne droite uniquement
        if (spell.lineOnly) _dzc = _dzc.filter(c => c.x === hero.position.x || c.y === hero.position.y);
        return { heroes: [], heroesOutOfRange: [], cells: _dzc };
      }
      case 'stealth_dash': {
        const cells = [];
        const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        dirs.forEach(({dx, dy}) => {
          for (let step = 1; step <= spell.range; step++) {
            const x = hero.position.x + dx * step, y = hero.position.y + dy * step;
            if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE) break;
            if (!this.getHeroAt(x, y) && !this._wallFor(x, y, hero)) {
              // throughWallOnly — Vérifier qu'il y a un mur sur le chemin
              if (spell.throughWallOnly) {
                let hasWallOnPath = false;
                for (let s = 1; s < step; s++) {
                  const checkX = hero.position.x + dx * s;
                  const checkY = hero.position.y + dy * s;
                  if (this._wallFor(checkX, checkY, hero)) {
                    hasWallOnPath = true;
                    break;
                  }
                }
                if (hasWallOnPath) cells.push({ x, y });
              } else {
                cells.push({ x, y });
              }
            }
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'fenino_q': {
        const all = this._getAllies(hero.playerIdx).filter(a => a !== hero && a.isAlive);
        return {
          heroes:           all.filter(a => this._manhattan(hero.position, a.position) <= effRange),
          heroesOutOfRange: all.filter(a => this._manhattan(hero.position, a.position) >  effRange),
          cells: _rangeCells()
        };
      }
      case 'fenino_w': {
        const all = this._getEnemies(hero.playerIdx);
        return {
          heroes:           all.filter(e => this._manhattan(hero.position, e.position) <= effRange),
          heroesOutOfRange: all.filter(e => this._manhattan(hero.position, e.position) >  effRange),
          cells: _rangeCells()
        };
      }
      case 'dash_to_ally': {
        const all = this._getAllies(hero.playerIdx).filter(a => a !== hero && a.isAlive);
        return {
          heroes:           all.filter(a => this._manhattan(hero.position, a.position) <= effRange),
          heroesOutOfRange: all.filter(a => this._manhattan(hero.position, a.position) >  effRange),
          cells: _rangeCells()
        };
      }
      case 'zaler_r':
        return { heroes: [], heroesOutOfRange: [], cells: _rangeCells() };
      case 'aegis_q': {
        // Les 4 cases adjacentes (même vides ou murs : seule la direction compte, sauf ennemi dessus)
        const cells = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}]
          .map(({ dx, dy }) => ({ x: hero.position.x + dx, y: hero.position.y + dy }))
          .filter(c => c.x >= 0 && c.x < MAP_SIZE && c.y >= 0 && c.y < MAP_SIZE);
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'aegis_r': {
        // 1 à 2 cases en ligne droite, sans mur sur la case ni entre (ligne de vue)
        const cells = [];
        for (const { dx, dy } of [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}])
          for (let step = 1; step <= effRange; step++) {
            const x = hero.position.x + dx * step, y = hero.position.y + dy * step;
            if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE || this._aegisImpactBlocked(hero, x, y)) break;
            cells.push({ x, y });
          }
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'nova_q': {
        const P = hero.novaPortals;
        if (!P) return { heroes: [], heroesOutOfRange: [], cells: [] };
        const other = P[this.novaQColor() === 'red' ? 'blue' : 'red'];
        return { heroes: [], heroesOutOfRange: [], cells: _rangeCells().filter(c =>
          !this.getHeroAt(c.x, c.y) && !(c.x === other.x && c.y === other.y)) };
      }
      case 'nova_wall': {
        const cells = [];
        for (const { dx, dy } of [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}])
          for (let step = 1; step <= effRange; step++) {
            const x = hero.position.x + dx * step, y = hero.position.y + dy * step;
            if (x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE && !isWall(x, y)) cells.push({ x, y });
          }
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'nova_r':
        return { heroes: [], heroesOutOfRange: [], cells: ['N', 'C', 'S'].flatMap(id => this._novaLaneCells(id)) };
      case 'trap':
        return { heroes: [], heroesOutOfRange: [], cells: _rangeCells().filter(c => !this.getHeroAt(c.x, c.y) && !this.traps.some(t => t.x === c.x && t.y === c.y)) };
      case 'line_zone': {
        const cells = [];
        const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        dirs.forEach(({dx, dy}) => {
          for (let step = spell.minRange ?? 1; step <= (spell.maxRange ?? spell.range); step++) {
            const cx = hero.position.x + dx * step, cy = hero.position.y + dy * step;
            if (cx >= 0 && cx < MAP_SIZE && cy >= 0 && cy < MAP_SIZE && !isWall(cx, cy))
              cells.push({ x: cx, y: cy });
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'cone_zone': {
        const coneCells = [];
        const seen = new Set();
        const coneDirs = [{fdx:1,fdy:0},{fdx:-1,fdy:0},{fdx:0,fdy:1},{fdx:0,fdy:-1}];
        coneDirs.forEach(({fdx, fdy}) => {
          for (let gx = 0; gx < MAP_SIZE; gx++) {
            for (let gy = 0; gy < MAP_SIZE; gy++) {
              const fwd = fdx !== 0 ? (gx - hero.position.x) * fdx : (gy - hero.position.y) * fdy;
              const lat = fdx !== 0 ? Math.abs(gy - hero.position.y) : Math.abs(gx - hero.position.x);
              if (fwd >= 1 && fwd <= spell.range && lat <= fwd && !isWall(gx, gy)) {
                const k = `${gx},${gy}`;
                if (!seen.has(k)) { seen.add(k); coneCells.push({ x: gx, y: gy }); }
              }
            }
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells: coneCells };
      }
      case 'bomb_zone': {
        const allCells = [];
        for (let gx = 0; gx < MAP_SIZE; gx++)
          for (let gy = 0; gy < MAP_SIZE; gy++)
            if (!isWall(gx, gy)) allCells.push({ x: gx, y: gy });
        return { heroes: [], heroesOutOfRange: [], cells: allCells };
      }
      case 'place_glyph': {
        const cells = [];
        for (let x = 0; x < MAP_SIZE; x++) {
          for (let y = 0; y < MAP_SIZE; y++) {
            if (!isWall(x, y) && this._manhattan(hero.position, { x, y }) <= effRange
                && (x !== hero.position.x || y !== hero.position.y)
                && (spell.ignoresLoS || this._hasLineOfSight(hero.position, { x, y }))) {
              cells.push({ x, y });
            }
          }
        }
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'wind_glyph': {
        const cells = [];
        const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        dirs.forEach(({dx, dy}) => {
          for (let step = 1; step <= effRange; step++) {
            const x = hero.position.x + dx * step, y = hero.position.y + dy * step;
            if (this._wallFor(x, y, hero)) break;
            cells.push({ x, y });
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells };
      }
      case 'push_enemy': {
        const _peAll = this._getEnemies(hero.playerIdx);
        return {
          heroes:           _peAll.filter(e => this._manhattan(hero.position, e.position) <= effRange),
          heroesOutOfRange: _peAll.filter(e => this._manhattan(hero.position, e.position) >  effRange),
          cells: []
        };
      }
      case 'hate_wall': {
        const _hwDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        const _hwCells = _hwDirs.map(({dx, dy}) => ({
          x: hero.position.x + dx * spell.range,
          y: hero.position.y + dy * spell.range
        })).filter(c => c.x >= 0 && c.x < MAP_SIZE && c.y >= 0 && c.y < MAP_SIZE && !isWall(c.x, c.y));
        return { heroes: [], heroesOutOfRange: [], cells: _hwCells };
      }
      case 'swap_ally': {
        const _saAll = this._getAllies(hero.playerIdx).filter(a => a !== hero && a.isAlive);
        if (spell.targetAll) return { heroes: _saAll, heroesOutOfRange: [], cells: [] };
        return {
          heroes:           _saAll.filter(a => this._manhattan(hero.position, a.position) <= effRange),
          heroesOutOfRange: _saAll.filter(a => this._manhattan(hero.position, a.position) >  effRange),
          cells: []
        };
      }
      case 'dash_behind_enemy': {
        const _dbeAll = this._getEnemies(hero.playerIdx);
        const _dbeValid = _dbeAll.filter(e => {
          const ex = e.position.x - hero.position.x, ey = e.position.y - hero.position.y;
          if (ex !== 0 && ey !== 0) return false;
          return Math.abs(ex) + Math.abs(ey) <= effRange;
        });
        const _dbeLineCells = _rangeCells().filter(c => c.x === hero.position.x || c.y === hero.position.y);
        return {
          heroes:           _dbeValid,
          heroesOutOfRange: _dbeAll.filter(e => !_dbeValid.includes(e)),
          cells: _dbeLineCells
        };
      }
      case 'lame_eau': {
        const _leCells = [];
        [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}].forEach(({dx, dy}) => {
          const tx = hero.position.x + dx * 2, ty = hero.position.y + dy * 2;
          if (tx >= 0 && tx < MAP_SIZE && ty >= 0 && ty < MAP_SIZE && !isWall(tx, ty))
            _leCells.push({ x: tx, y: ty });
        });
        return { heroes: [], heroesOutOfRange: [], cells: _leCells };
      }
      case 'no_target':
        if (spell.targetAll) return { heroes: this._getEnemies(hero.playerIdx), heroesOutOfRange: [], cells: [] };
        if (spell.adjacentHit) {
          const all = this._getEnemies(hero.playerIdx);
          return {
            heroes:           all.filter(e => this._chebyshev(hero.position, e.position) <= 1),
            heroesOutOfRange: all.filter(e => this._chebyshev(hero.position, e.position) >  1),
            cells: []
          };
        }
        return { heroes: this._getEnemies(hero.playerIdx).filter(e => this._manhattan(hero.position, e.position) <= spell.range), heroesOutOfRange: [], cells: [] };
      case 'abyss_w': {
        // Dash orthogonal en ligne droite jusqu'à range cases
        const _awCells = [];
        const _awDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        _awDirs.forEach(({dx, dy}) => {
          for (let step = 1; step <= effRange; step++) {
            const cx = hero.position.x + dx * step, cy = hero.position.y + dy * step;
            if (this._wallFor(cx, cy, hero)) break;
            if (!this.getHeroAt(cx, cy)) _awCells.push({ x: cx, y: cy });
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells: _awCells };
      }
      case 'abyss_r': {
        // Ennemi à distance 8-10 (sans ligne de vue)
        const _arAll = this._getEnemies(hero.playerIdx);
        const _arMin = spell.minRange || 8;
        const _arValid = _arAll.filter(e => {
          const d = this._manhattan(hero.position, e.position);
          return d >= _arMin && d <= effRange;
        });
        return {
          heroes:           _arValid,
          heroesOutOfRange: _arAll.filter(e => !_arValid.includes(e)),
          cells: []
        };
      }
      case 'pibot_w':
        return { heroes: [], heroesOutOfRange: [], cells: [] };
      case 'solo_recall': {
        if (hero.soloRecallActive) {
          // Réactivation : pas de cible à sélectionner
          return { heroes: [], heroesOutOfRange: [], cells: [] };
        }
        // 1er lancer : tous les alliés vivants
        const allies = this._getAllies(hero.playerIdx).filter(a => a !== hero && a.isAlive && a.position);
        return { heroes: allies, heroesOutOfRange: [], cells: [] };
      }
      case 'pibot_r': {
        // Cellules orthogonales dans la portée (ligne droite)
        const prCells = [];
        const prDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        prDirs.forEach(({dx, dy}) => {
          for (let step = 1; step <= spell.range; step++) {
            const cx = hero.position.x + dx * step, cy = hero.position.y + dy * step;
            if (this._wallFor(cx, cy, hero)) break;
            prCells.push({ x: cx, y: cy });
          }
        });
        return { heroes: [], heroesOutOfRange: [], cells: prCells };
      }
      case 'faena_w': {
        // Cellules adjacentes libres (range 1)
        const fwCells = [];
        const fwDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        fwDirs.forEach(({dx, dy}) => {
          const cx = hero.position.x + dx, cy = hero.position.y + dy;
          if (!this._wallFor(cx, cy, hero) && !this.getHeroAt(cx, cy))
            fwCells.push({ x: cx, y: cy });
        });
        return { heroes: [], heroesOutOfRange: [], cells: fwCells };
      }
      case 'faena_r':
        // Zone diamond size 1, portée 5 — même highlight que diamond_zone
        return { heroes: [], heroesOutOfRange: [], cells: _rangeCells() };
      case 'noyala_q': {
        // Cases adjacentes libres (range 1) ; aucune si Noyala a déjà son maximum de loups
        const nqCells = [];
        if (spell.maxWolves && this.noyalaWolves.filter(w => w.ownerInstanceId === hero.instanceId).length >= spell.maxWolves)
          return { heroes: [], heroesOutOfRange: [], cells: [] };
        [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}].forEach(({dx, dy}) => {
          const cx = hero.position.x + dx, cy = hero.position.y + dy;
          if (!this._wallFor(cx, cy, hero) && !this.getHeroAt(cx, cy) &&
              !this.noyalaWolves.some(w => w.x === cx && w.y === cy))
            nqCells.push({ x: cx, y: cy });
        });
        return { heroes: [], heroesOutOfRange: [], cells: nqCells };
      }
      case 'noyala_r':
        // Positions des loups de Noyala sur toute la carte
        return {
          heroes: [], heroesOutOfRange: [],
          cells: this.noyalaWolves
            .filter(w => w.ownerInstanceId === hero.instanceId)
            .map(w => ({ x: w.x, y: w.y }))
        };
      case 'sylvia_q': {
        // Arbres à portée ≤5 (sans LdV) comme cellules cibles
        const sqTrees = (this.sylviaTrees || []).filter(t =>
          this._manhattan(hero.position, t) <= effRange && !this.getHeroAt(t.x, t.y)
        );
        return { heroes: [], heroesOutOfRange: [], cells: sqTrees.map(t => ({ x: t.x, y: t.y })) };
      }
      case 'sylvia_w': {
        // Ennemis en ligne orthogonale, portée 5
        const swAll = this._getEnemies(hero.playerIdx);
        const swInLine = swAll.filter(e => e.position.x === hero.position.x || e.position.y === hero.position.y);
        return {
          heroes:           swInLine.filter(e => this._manhattan(hero.position, e.position) <= effRange),
          heroesOutOfRange: swInLine.filter(e => this._manhattan(hero.position, e.position) > effRange),
          cells: []
        };
      }
      case 'maahes_q': {
        // Cases libres à 1 case orthogonale (destination du dash)
        const mqTargetCells = [];
        const mqDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        mqDirs.forEach(({dx, dy}) => {
          const nx = hero.position.x + dx, ny = hero.position.y + dy;
          if (this._wallFor(nx, ny, hero) || this.getHeroAt(nx, ny)) return;
          mqTargetCells.push({ x: nx, y: ny });
        });
        return { heroes: [], heroesOutOfRange: [], cells: mqTargetCells };
      }
      case 'maahes_r': {
        // Ennemis en ligne orthogonale ≤3 cases, sans LdV
        const mrAllEnemies = this._getEnemies(hero.playerIdx);
        const mrInLine = mrAllEnemies.filter(e =>
          e.position.x === hero.position.x || e.position.y === hero.position.y
        );
        const mrInRange  = mrInLine.filter(e => this._manhattan(hero.position, e.position) <= spell.range);
        const mrOutRange = mrInLine.filter(e => this._manhattan(hero.position, e.position) > spell.range);
        // Cibles déjà touchées ce tour → hors portée (anneau rouge)
        const mrAvail   = mrInRange.filter(e => !hero.maahesRTargetsHit[e.instanceId]);
        const mrAlready = mrInRange.filter(e => !!hero.maahesRTargetsHit[e.instanceId]);
        const mrLineCells = [];
        const mrDirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
        mrDirs.forEach(({dx, dy}) => {
          for (let s = 1; s <= spell.range; s++) {
            const cx = hero.position.x + dx * s, cy = hero.position.y + dy * s;
            if (cx < 0 || cx >= MAP_SIZE || cy < 0 || cy >= MAP_SIZE) break;
            mrLineCells.push({ x: cx, y: cy });
          }
        });
        return { heroes: mrAvail, heroesOutOfRange: [...mrAlready, ...mrOutRange], cells: mrLineCells };
      }
      default:
        return { heroes: [], heroesOutOfRange: [], cells: [] };
    }
  }

  // ============================================================
  // DAMAGE
  // ============================================================

  _calcSpellDmg(caster, spell, target) {
    // bonusAdOnly : le ratio AD ne compte que l'AD bonus (AD actuelle − AD de base du héros)
    const _adForRatio = spell.bonusAdOnly ? Math.max(0, caster.ad - (HERO_TYPES[caster.id]?.ad ?? caster.ad)) : caster.ad;
    let raw = spell.baseDamage + _adForRatio * (spell.adRatio || 0) + this._effectiveAP(caster) * (spell.apRatio || 0);
    if (caster.items.includes('pistolet_magique') && (spell.adRatio || 0) > 0 && (spell.apRatio || 0) > 0)
      raw = Math.floor(raw * 1.2);
    // Passif Lumière filante (Velna) : +10% dégâts magiques si dash effectué avant ce sort
    if (caster.passive === 'velna_passive' && caster.velnaLumiereActive && spell.damageType === 'magical')
      raw = Math.floor(raw * 1.1);
    // Passif Lion divin (Maahes) : +15% dégâts de sorts si bouclier actif
    if (caster.passive === 'maahes_passive' && (caster.shield || 0) > 0) {
      raw = Math.floor(raw * 1.25);
      this.addLog(`${caster.name} — Lion divin : +25% dégâts (bouclier ${caster.shield})`);
    }
    // Anneau Divin — Ultime Chasseur : +15% dégâts physiques sur le Sort 3
    if (caster.items.includes('anneau_divin') && spell.damageType === 'physical') {
      const _aDivIdx = caster.spells.findIndex(s => s.id === spell.id);
      if (_aDivIdx === 2) raw = Math.floor(raw * 1.15);
    }
    const armorPen    = this._armorPenFlat(caster);
    const mrPen       = this._mrPenFlat(caster);
    const armorPenPct = (caster.items.includes('arc_perforant_anges') || caster.items.includes('arc_des_morts')) ? 35 : caster.items.includes('arc_percant') ? 20 : 0;
    const _hasBaton   = caster.items.includes('baton_des_abysses');
    const _hasCristal = caster.items.includes('cristal_de_vide');
    const mrPenPct    = _hasBaton ? 40 : (_hasCristal ? 15 : 0);   // Bâton des Abysses : 40 % (1.7.0, avant 35)
    const capMRAtZero = _hasCristal && !_hasBaton;
    let dmg = this._reduceDmg(raw, spell.damageType, target, armorPen, mrPen, armorPenPct, mrPenPct, capMRAtZero);
    // Bâton des Abysses : si la RM passe négative À CAUSE du Bâton, plafonner à ×1,35
    // Si la RM était déjà négative avant, laisser l'exponentielle naturelle s'appliquer
    if (_hasBaton && spell.damageType === 'magical') {
      const mrShredMult = (target.statusEffects || []).filter(e => e.type === 'mr_shred').reduce((m, e) => m * (1 - e.pct / 100), 1);
      const _mrBeforeBaton = Math.min(80, Math.floor(target.mr * mrShredMult) - mrPen);
      const _baseMRBaton   = target.mr * mrShredMult;
      const _batonEffMR    = Math.min(80, Math.floor(_baseMRBaton - Math.abs(_baseMRBaton) * 35 / 100) - mrPen);
      if (_mrBeforeBaton >= 0 && _batonEffMR < 0) dmg = Math.floor(raw * 1.35);
    }
    if (armorPen > 0 && target.armor - armorPen < 15) dmg = Math.floor(dmg * 1.1);
    return dmg;
  }

  _effectiveAP(hero) {
    return hero.items.includes('chapeau_de_dieu') ? Math.floor(hero.ap * 1.4) : hero.ap;
  }

  // Effets « par attaque de base » (une fois par attaque, même si elle touche plusieurs cibles) :
  //  - Lames Navitiennes : −1 CD sur tous les sorts, au plus 3 fois par tour (patch 1.3)
  //  - Faux Bleue du Mal : récupère 7 % du mana manquant (patch 1.3 : toutes les AA)
  _onHitPerAttack(attacker) {
    if (attacker.items.includes('lames_navitiennes') && (attacker._navitCdThisTurn || 0) < 2) {   // 1.7.0 : avant 3
      attacker._navitCdThisTurn = (attacker._navitCdThisTurn || 0) + 1;
      attacker.spells.forEach(sp => { if ((attacker.cooldowns[sp.id] || 0) > 0) attacker.cooldowns[sp.id]--; });
      this.addLog(`${attacker.name} — Lames Navitiennes : −1 CD sur tous les sorts`);
    }
    if (attacker.items.includes('faux_bleue_du_mal')) {
      const _fbMana = Math.floor((attacker.maxMana - attacker.currentMana) * 0.07);
      if (_fbMana > 0) { attacker.currentMana = Math.min(attacker.maxMana, attacker.currentMana + _fbMana); this.addLog(`${attacker.name} — Faux Bleue : +${_fbMana} mana`); }
    }
  }

  // Lame du Diable (patch 1.3) : 0,5 % des HP max de la cible par tour global écoulé,
  // plafonné à 6 % au corps à corps (atteint au tour 12) et 4 % à distance (tour 8) depuis la 1.6.0
  // (avant : 9 % / 7 %).
  // 1.7.1 : plafond 7 % / 5 % seulement si la cible a au moins 700 (corps à corps) / 500 (distance)
  // HP max de plus que le porteur, sinon 2,5 % / 1,5 %.
  _diablePct(melee, attacker = null, target = null) {
    const gap = attacker && target ? target.maxHP - attacker.maxHP : Infinity;
    const big = gap >= (melee ? 700 : 500);
    const cap = melee ? (big ? 0.07 : 0.025) : (big ? 0.05 : 0.015);
    return Math.min(cap, 0.005 * this.globalTurn);   // 1.7.0 : 7 % / 5 %, avant 6 % / 4 %
  }

  // Rune Attaque Rapide (patch 1.3) : 3 AA sur la même cible en 3 tours ou moins → +12 % de
  // dégâts sur cette cible jusqu'à un tour sans lui infliger de dégâts ; changer de cible arrête
  // tout. Quand le bonus s'arrête : 3 tours de recharge avant de pouvoir le réactiver.
  _attaqueRapideHit(attacker, target) {
    if (attacker._r1Target !== target.instanceId) {
      if (attacker._r1BonusTarget) this._endAttaqueRapide(attacker, 'changement de cible');
      attacker._r1Target = target.instanceId;
      attacker._r1Hits = [];
    }
    if (attacker.runeCd > 0 || attacker._r1BonusTarget) return;
    attacker._r1Hits = (attacker._r1Hits || []).filter(t => t >= this.globalTurn - 2);
    attacker._r1Hits.push(this.globalTurn);
    if (attacker._r1Hits.length >= 3) {
      attacker._r1BonusTarget = target.instanceId;
      attacker._r1LastDmgTurn = this.globalTurn;
      attacker._r1Hits = [];
      this.addLog(`${attacker.name} — Attaque Rapide : +12% dégâts sur ${target.name}`);
    }
  }

  _endAttaqueRapide(hero, why) {
    hero._r1BonusTarget = null;
    hero._r1Hits = [];
    hero.runeCd = 3;
    this.addLog(`${hero.name} — Attaque Rapide : bonus terminé (${why})`);
  }

  // ── Patch 1.7.0 — objets ────────────────────────────────────
  // Attaques de base données par les objets (stats extraAutoAttacks + bonus de l'Enchanteur
  // Rouge, 1.7.0), plafonnées à MAX_ITEM_AA
  _cappedItemAA(hero) {
    let n = (hero.enchanteurUntil || 0) > this.globalTurn ? 1 : 0;
    for (const id of hero.items) n += EQUIPMENT[id]?.stats?.extraAutoAttacks || 0;
    return Math.min(MAX_ITEM_AA, n);
  }

  // Attaques de base autorisées au début du tour : 1 + objets (plafonnés) + autres sources
  // (rune Vitesse Létale…)
  _aaAllowedAtTurnStart(hero) {
    let fromItems = 0;
    for (const id of hero.items) fromItems += EQUIPMENT[id]?.stats?.extraAutoAttacks || 0;
    const other = Math.max(0, (hero.extraAutoAttacks || 0) - fromItems);
    return 1 + this._cappedItemAA(hero) + other;
  }

  // Somme d'une statistique sur les objets du héros (Taarav : AD des objets → AP)
  _itemStatSum(hero, stat) {
    let n = 0;
    for (const id of hero.items) n += EQUIPMENT[id]?.stats?.[stat] || 0;
    return n;
  }

  // Bonus recalculés à la demande (1.7.0) : chaque bonus est mémorisé sur le héros (champ _xxx)
  // et remplacé par sa nouvelle valeur — achat, vente, annulation et clonage restent cohérents.
  //  - Poing de Rage : +50 % de l'AD de base
  //  - Masque du Dieu de la Guerre : AD = HP manquants × (10 % × part des HP manquants)
  //  - Casque de l'Empereur Ninja : +3 % Armure et RM par cumul
  //  - Taarav (passif) : l'AD donnée par les objets s'ajoute aussi à l'AP
  _recalcDynamicStats(hero) {
    if (!hero) return;
    const set = (key, stat, val) => {
      const old = hero[key] || 0;
      if (old === val) return;
      hero[stat] += val - old;
      hero[key] = val;
    };
    const has = id => hero.items.includes(id);
    set('_poingAD', 'ad', has('poing_de_rage') ? Math.floor(this._baseAD(hero) * 0.5) : 0);
    const miss = Math.max(0, hero.maxHP - hero.currentHP);
    set('_dieuGuerreAD', 'ad', has('masque_dieu_guerre') && hero.maxHP > 0 ? Math.floor(miss * 0.10 * miss / hero.maxHP) : 0);
    const ninja = has('casque_empereur_ninja') ? 3 * (hero.ninjaStacks || 0) : 0;
    set('_ninjaArmor', 'armor', ninja);
    set('_ninjaMR', 'mr', ninja);
    set('_taaravAP', 'ap', hero.passive === 'taarav_passive' ? this._itemStatSum(hero, 'ad') : 0);
    // Armure de la Vie (1.7.0) : +12 % des HP max donnés par les objets (gain ajouté aux HP actuels)
    const vie = has('armure_de_la_vie') ? Math.floor(this._itemStatSum(hero, 'maxHP') * 0.12) : 0;
    const dVie = vie - (hero._vieHP || 0);
    if (dVie !== 0) {
      hero.maxHP += dVie;
      hero._vieHP = vie;
      hero.currentHP = dVie > 0 ? hero.currentHP + dVie : Math.min(hero.currentHP, hero.maxHP);
    }
    // Œil Démoniaque (1.7.0) : AP = 2 % des HP max
    set('_oeilAP', 'ap', has('oeil_demoniaque') ? Math.floor(hero.maxHP * 0.02) : 0);
    // Sceptre de Mana / Sceptre de l'Ange (1.7.0) : AP = 1 % / 2 % du mana bonus (au-delà du mana de base du héros)
    const bonusMana = Math.max(0, hero.maxMana - (HERO_TYPES[hero.id]?.maxMana ?? hero.maxMana));
    set('_sceptreAP', 'ap', has('sceptre_ange') ? Math.floor(bonusMana * 0.02) : has('sceptre_de_mana') ? Math.floor(bonusMana * 0.01) : 0);
    // Épée de Mana / Épée de l'Ange (1.7.0) : AD = 2 % du mana max
    set('_manaAD', 'ad', (has('epee_de_mana') || has('epee_ange')) ? Math.floor(hero.maxMana * 0.02) : 0);
    // Torche Sombre (1.7.0) : +4 % d'AP (hors ce bonus) par ennemi vivant sous sa brûlure
    const torched = has('torche_sombre') ? this._getEnemies(hero.playerIdx).filter(e =>
      e.isAlive && (e.dots || []).some(d => d.label === 'Torche Sombre' && d.caster === hero)).length : 0;
    set('_torcheAP', 'ap', torched ? Math.floor((hero.ap - (hero._torcheAP || 0)) * 0.04 * torched) : 0);
  }

  // Masque des Abysses : la cible est-elle à ≤ 7 cases d'un ennemi qui le porte ?
  _abyssMaskNear(target) {
    if (!target.position) return false;
    return this._getEnemies(target.playerIdx).some(h =>
      h.position && h.items.includes('masque_des_abysses') && this._manhattan(h.position, target.position) <= 7);
  }

  // Soin d'un objet (hémorragie −50 %, efficacité des soins du porteur) ; renvoie le soin réel
  _itemHeal(hero, amount) {
    if (!hero.isAlive || amount <= 0) return 0;
    const heal = Math.floor(amount * (hero.hemorrhageTurns > 0 ? 0.5 : 1) * (1 + (hero.healEfficiency || 0) / 100));
    const before = hero.currentHP;
    hero.currentHP = Math.min(hero.maxHP, hero.currentHP + heal);
    this.stats.addHeal(hero.id, hero.currentHP - before);
    return hero.currentHP - before;
  }

  // Hache de Guerre / Lance du Héros / Fouet Tranchant : 1re attaque de base du tour. Bonus sur la
  // cible, éclaboussure à ≤ 5 cases de la cible (0,4×AD, 0,2×AD à distance) ; Fouet : ralentit de
  // 1 PM ; Lance : ces dégâts ont 100 % de vol de vie (complète le vol de vie normal).
  _firstAttackProcs(attacker, target, center) {
    if (!center) return;
    const ranged = attacker.po > 1;
    const PROCS = [
      ['lance_du_heros', 0.75, 'Lance du Héros'],
      ['fouet_tranchant', 0.6, 'Fouet Tranchant'],
      ['hache_de_guerre', 0.5, 'Hache de Guerre'],
    ];
    for (const [id, ratio, label] of PROCS) {
      if (!attacker.items.includes(id)) continue;
      let total = 0;
      const hit = (e, raw) => {
        const d = this._reduceDmg(Math.floor(raw), 'physical', e, this._armorPenFlat(attacker));
        if (d <= 0) return;
        this._applyDamage(e, d, attacker, 'physical');
        total += d;
        this.addLog(`${attacker.name} — ${label} → ${e.name} : −${d} dégâts physiques`);
        if (id === 'fouet_tranchant' && e.isAlive) {
          e.statusEffects = e.statusEffects || [];
          e.statusEffects.push({ type: 'slow', pmReduction: 1, turns: 1, label });
        }
      };
      if (target.isAlive) hit(target, attacker.ad * ratio);
      for (const e of this._getEnemies(attacker.playerIdx)) {
        if (e === target || !e.position || this._manhattan(center, e.position) > 5) continue;
        hit(e, attacker.ad * (ranged ? 0.2 : 0.4));
      }
      if (id === 'lance_du_heros' && total > 0) {
        const extra = this._itemHeal(attacker, Math.floor(total * Math.max(0, 1 - (attacker.lifeSteal || 0) / 100)));
        if (extra > 0) this.addLog(`${attacker.name} — Lance du Héros : +${extra} HP (vol de vie 100%)`);
      }
    }
  }

  // Épée des Morts : un ennemi vient de mourir. Pour chaque porteur adverse qui l'a tué ou blessé
  // dans les 3 derniers tours : dégâts différés annulés, soin de 0,5×Armure % des HP max.
  _morteOnDeath(dead, killer) {
    for (const h of this._getEnemies(dead.playerIdx)) {
      if (!h.items.includes('epee_des_morts')) continue;
      const hurt = (dead.damageContributors || {})[h.id];
      if (h !== killer && !(hurt != null && this.globalTurn - hurt <= 3)) continue;
      h.morteDebt = [0, 0, 0];
      const heal = this._itemHeal(h, Math.floor(h.maxHP * Math.max(0, h.armor) * 0.005));
      this.addLog(`${h.name} — Épée des Morts : dégâts différés annulés, +${heal} HP`);
    }
  }

  // Nuit du Fléau : 2 sorts à dégâts physiques sur le même ennemi en 3 tours ou moins
  _fleauProc(caster, targets) {
    caster.fleauHits = caster.fleauHits || {};
    for (const t of targets) {
      const hist = (caster.fleauHits[t.instanceId] || []).filter(turn => turn >= this.globalTurn - 2);
      hist.push(this.globalTurn);
      caster.fleauHits[t.instanceId] = hist;
      if (hist.length < 2 || !t.isAlive || this.globalTurn < (caster.fleauCdTurn || 0)) continue;
      caster.fleauHits[t.instanceId] = [];
      const d = this._reduceDmg(Math.floor(t.maxHP * (caster.po > 1 ? 0.04 : 0.06)), 'physical', t, this._armorPenFlat(caster));
      this._applyDamage(t, d, caster, 'physical');
      const sh = Math.floor(d * 0.35);
      if (sh > 0) {
        caster.shield = (caster.shield || 0) + sh;
        caster.shieldTurnsLeft = Math.max(caster.shieldTurnsLeft || 0, 3);
      }
      caster.fleauCdTurn = this.globalTurn + 4;
      this.addLog(`${caster.name} — Nuit du Fléau → ${t.name} : −${d} dégâts physiques, bouclier +${sh}`);
    }
  }

  // Passif Soif de vie (Hydre de Poséidon) : 3% des HP max de l'attaquant en dégâts physiques
  // (réduits par l'armure, comme Cœur de Titane) à tous les ennemis à ≤4 cases (Manhattan) du centre.
  // Hydre de Poséidon (1.7.0) : chaque attaque de base → 2 % des HP max du porteur à la cible et
  // 3 % aux autres ennemis à ≤ 4 cases d'elle, en dégâts physiques (avant : 1re attaque, 3 % à tous)
  _hydreSplash(attacker, target, center) {
    if (!center) return;
    this._getEnemies(attacker.playerIdx).filter(e =>
      e.isAlive && e.position && (e === target || this._manhattan(center, e.position) <= 4)
    ).forEach(e => {
      const dmg = this._reduceDmg(Math.floor(attacker.maxHP * (e === target ? 0.02 : 0.03)), 'physical', e);
      if (dmg <= 0) return;
      this._applyDamage(e, dmg, attacker, 'physical');
      this.addLog(`${attacker.name} — Hydre de Poséidon : −${dmg} dégâts physiques (${e.name})`);
    });
  }

  _reduceDmg(raw, dmgType, target, armorPen = 0, mrPen = 0, armorPenPct = 0, mrPenPct = 0, capMRAtZero = false) {
    if (dmgType === 'physical') {
      const effectiveArmor = Math.min(80, Math.floor(target.armor - Math.abs(target.armor) * armorPenPct / 100) - armorPen);
      let dmg;
      if (effectiveArmor >= 0) {
        dmg = Math.floor(raw * (1 - effectiveArmor / 100));
      } else {
        dmg = Math.floor(raw * (1 + 3 * Math.pow(-effectiveArmor, 1.3) / 100));
      }
      if (target.passive === 'rock_solid') dmg = Math.floor(dmg * 0.75);
      return Math.max(0, dmg);
    }
    if (dmgType === 'magical') {
      const mrShredMult = (target.statusEffects || [])
        .filter(e => e.type === 'mr_shred')
        .reduce((m, e) => m * (1 - e.pct / 100), 1);
      const _baseMR = target.mr * mrShredMult;
      const rawEffMR = Math.min(80, Math.floor(_baseMR - Math.abs(_baseMR) * mrPenPct / 100) - mrPen);
      const effectiveMR = capMRAtZero ? Math.max(0, rawEffMR) : rawEffMR;
      if (effectiveMR >= 0) {
        return Math.max(0, Math.floor(raw * (1 - effectiveMR / 100)));
      } else {
        return Math.floor(raw * (1 + 3 * Math.pow(-effectiveMR, 1.3) / 100));
      }
    }
    return Math.max(0, Math.floor(raw));
  }

  _applyHemorrhage(attacker, target, turns = 1, dmgType = 'physical') {
    if (!attacker || !target.isAlive || target.playerIdx === attacker.playerIdx) return;
    if (dmgType === 'physical' && (attacker.items.includes('lame_ensanglanté') || attacker.items.includes('arc_des_morts'))) {
      target.hemorrhageTurns = Math.max(target.hemorrhageTurns || 0, turns);
    }
    if (dmgType === 'magical' && (attacker.items.includes('boule_du_demon') || attacker.items.includes('livre_des_morts_vivants'))) {
      target.hemorrhageTurns = Math.max(target.hemorrhageTurns || 0, turns);
      this.addLog(`${target.name} — Hémorragie magique !`);
    }
  }

  // Applique dégâts d'un sort + passifs liés (hémorragie si physique ou magique)
  _applySpellDamage(caster, spell, target, dmg) {
    // Passif Voile Antimagie : bloque les dégâts d'un sort magique 1 fois tous les 3 tours
    if (target.items?.includes('voile_antimagie') && spell.damageType === 'magical' && target.voileCooldown <= 0) {
      target.voileCooldown = 3;
      this.addLog(`${target.name} — Le Voile : dégâts magiques bloqués !`);
      return;
    }
    // Passif Focus Lointain : +15% dégâts magiques si marque active sur la cible
    if (spell.damageType === 'magical' && caster.items?.includes('focus_lointain') && target.playerIdx !== caster.playerIdx) {
      if (caster.focusLointainMarks?.[target.instanceId]) {
        dmg = Math.floor(dmg * 1.15);
        delete caster.focusLointainMarks[target.instanceId];
        this.addLog(`${caster.name} — Focus Lointain : +15% dégâts magiques`);
      }
    }
    this._applyDamage(target, dmg, caster, spell.damageType || 'physical');
    if (spell.damageType === 'physical' || spell.damageType === 'magical') {
      this._applyHemorrhage(caster, target, 1, spell.damageType);
    }
    // 1.7.0 : un vrai sort du héros (pas un effet d'objet) a infligé des dégâts physiques à un ennemi
    if (this._spellDmgContext && this._castPhysTargets && spell.damageType === 'physical' && spell.id
        && target.playerIdx !== caster.playerIdx && caster.spells.some(s => s.id === spell.id)) {
      this._castPhysTargets.add(target);
    }
    // Épée de l'Ange (1.7.0) : un sort à dégâts physiques inflige +4 % (3 % à distance) du mana max
    if (this._spellDmgContext && spell.damageType === 'physical' && spell.id && target.isAlive
        && target.playerIdx !== caster.playerIdx && caster.items?.includes('epee_ange') && caster.spells.some(sp => sp.id === spell.id)) {
      const _eaDmg = this._reduceDmg(Math.floor(caster.maxMana * (caster.po > 1 ? 0.03 : 0.04)), 'physical', target, this._armorPenFlat(caster));
      if (_eaDmg > 0) { this._applyDamage(target, _eaDmg, caster, 'physical'); this.addLog(`${caster.name} — Épée de l'Ange : −${_eaDmg} dégâts physiques`); }
    }
    // Passif Ceinture Propulsée : +0,1×AP dégâts magiques si dash effectué ce tour
    if (caster.ceinturePropulseeThisTurn && target.isAlive) {
      const _ceintureDmg = this._reduceDmg(Math.floor(0.1 * this._effectiveAP(caster)), 'magical', target);
      if (_ceintureDmg > 0) { this._applyDamage(target, _ceintureDmg, caster, 'magical'); this.addLog(`${caster.name} — Ceinture Propulsée : +${_ceintureDmg} dégâts magiques`); }
    }
    // Passif Dans la chair (Frigiel) : +7% HP max cible en dégâts bruts par sort (5 % avant la 1.5.1)
    if (caster.passive === 'dans_la_chair' && target.isAlive) {
      const bonusRaw = Math.floor(target.maxHP * 0.07);
      this._applyDamage(target, bonusRaw, caster, 'raw');
      this.addLog(`${caster.name} — Passif : Dans la chair −${bonusRaw} HP bruts`);
    }
    // Passif Torche Sombre : DOT magique 3 tours
    if (caster.items?.includes('torche_sombre') && target.playerIdx !== caster.playerIdx && target.isAlive) {
      const dotDmg = Math.floor(20 + 0.15 * this._effectiveAP(caster));   // 1.7.0 : avant 0,1×AP
      target.dots = (target.dots || []).filter(d => !(d.label === 'Torche Sombre' && d.caster === caster));
      target.dots.push({ dmgPerTurn: dotDmg, type: 'magical', turns: 3, caster, label: 'Torche Sombre' });
    }
    // Passif Masque de Larme : DOT brut 3 tours (2% HP max cible) — s'additionne à chaque sort
    // (conservé au patch 1.3, en plus du bonus de dégâts en combat)
    if (caster.items?.includes('masque_de_larme') && target.playerIdx !== caster.playerIdx && target.isAlive) {
      const dotDmg = Math.floor(target.maxHP * 0.02);
      target.dots = target.dots || [];
      target.dots.push({ dmgPerTurn: dotDmg, type: 'raw', turns: 3, caster, label: 'Masque de Larme' });
    }
    // Passif Sceptre du Malin : si ultime (index 2) magique → 20+0.15AP dégâts magiques bonus
    if (caster.items?.includes('sceptre_du_malin') && spell.damageType === 'magical'
        && target.playerIdx !== caster.playerIdx && target.isAlive) {
      const _ultIdx = caster.spells.findIndex(s => s.id === spell.id);
      if (_ultIdx === 2) {
        const bonusRaw = Math.floor(20 + 0.15 * this._effectiveAP(caster));
        const bonusDmg = this._reduceDmg(bonusRaw, 'magical', target);
        this._applyDamage(target, bonusDmg, caster, 'magical');
        this.addLog(`${caster.name} — Sceptre du Malin : −${bonusDmg} dégâts magiques bonus`);
      }
    }
    // Passif Écho du Malin : 0,15×AP dégâts magiques à la cible + ennemis à ≤5 cases (CD 3 tours)
    if (!this._echoInProgress && (caster._echoCooldown || 0) === 0
        && caster.items?.includes('echo_du_malin') && spell.damageType === 'magical'
        && target.playerIdx !== caster.playerIdx && target.isAlive) {
      this._echoInProgress = true;
      const echoDmgRaw = Math.floor(70 + 0.1 * this._effectiveAP(caster));   // 1.7.0 : avant 0,15×AP
      if (echoDmgRaw > 0) {
        const echoTargets = this._getEnemies(caster.playerIdx).filter(e =>
          e.isAlive && e.position && target.position &&
          this._manhattan(target.position, e.position) <= 5
        );
        echoTargets.forEach(e => {
          const echoDmg = this._reduceDmg(echoDmgRaw, 'magical', e);
          if (echoDmg > 0) {
            this._applyDamage(e, echoDmg, caster, 'magical');
            this.addLog(`${caster.name} — Écho du Malin → ${e.name}: −${echoDmg} dégâts magiques`);
          }
        });
      }
      caster._echoCooldown = 3;
      this._echoInProgress = false;
    }
    // Passif Focus Lointain : pose une marque si le sort magique touche à >5 cases
    if (spell.damageType === 'magical' && caster.items?.includes('focus_lointain')
        && target.playerIdx !== caster.playerIdx
        && caster.position && target.position
        && this._manhattan(caster.position, target.position) > 5) {
      if (!caster.focusLointainMarks) caster.focusLointainMarks = {};
      caster.focusLointainMarks[target.instanceId] = true;
    }

    // ── Hooks Runes (sort) ───────────────────────────────────
    if (caster.runeId && target.playerIdx !== caster.playerIdx && target.isAlive) {
      // Rune 5 — Décharge : 2e sort sur même cible → bonus magique
      if (caster.runeId === 'decharge' && !(caster.runeCd > 0)) {
        caster._r5SpellHits[target.instanceId] = (caster._r5SpellHits[target.instanceId] || 0) + 1;
        if (caster._r5SpellHits[target.instanceId] >= 2) {
          const _r5Raw = Math.floor(60 + 0.15 * caster.ad + 0.4 * this._effectiveAP(caster));
          const _r5Dmg = this._reduceDmg(_r5Raw, 'magical', target);
          if (_r5Dmg > 0) { this._applyDamage(target, _r5Dmg, caster, 'magical'); this.addLog(`${caster.name} — Décharge : −${_r5Dmg} dégâts magiques`); }
          caster._r5SpellHits[target.instanceId] = 0;
          caster.runeCd = 4;
        }
      }
      // Rune 9 — Comète : enregistrer la position de la cible
      if (caster.runeId === 'comete' && !(caster.runeCd > 0) && target.position) {
        caster._r9Pending = { targetId: target.instanceId, x: target.position.x, y: target.position.y };
        caster.runeCd = 4;
      }
      // Rune 11 — Toucher Sombre : DOT 20+0,1×AP sur la cible
      if (caster.runeId === 'toucher_sombre') {
        const _r11DmgPT = Math.floor(20 + 0.1 * this._effectiveAP(caster));
        target.dots = target.dots || [];
        target.dots = target.dots.filter(d => !(d.label === 'Toucher Sombre' && d.caster === caster));
        target.dots.push({ dmgPerTurn: _r11DmgPT, type: 'magical', turns: 1, caster, label: 'Toucher Sombre' });
      }
    }
  }

  // Couronne du Gladiateur (1.7.0) : allié protégé = le plus proche du porteur à ≤ 6 cases (un seul)
  _gladiatorWard(wearer) {
    if (!wearer.position) return null;
    let best = null, bestD = 7;
    for (const a of this.players[wearer.playerIdx].heroes) {
      if (a === wearer || !a.isAlive || !a.position) continue;
      const d = this._manhattan(wearer.position, a.position);
      if (d < bestD) { best = a; bestD = d; }
    }
    return best;
  }

  // Enchanteur Rouge (1.7.0) : 20 dégâts magiques par attaque de base pendant le bonus
  _enchanteurHit(attacker, target) {
    const dmg = this._reduceDmg(20, 'magical', target);
    if (dmg > 0) { this._applyDamage(target, dmg, attacker, 'magical'); this.addLog(`${attacker.name} — Enchanteur Rouge : −${dmg} dégâts magiques`); }
  }

  // Soins et boucliers donnés aux alliés par un sort (1.7.0) : relevés avant / après le sort.
  _allySupportSnap(caster) {
    return this._getAllies(caster.playerIdx).map(a => ({ a, hp: a.currentHP, sh: a.shield || 0 }));
  }

  // Sanctuaire de Lune et Enchanteur Rouge (1.7.0), d'après ce que le sort a donné à chaque allié
  // (hors lanceur) : soin = HP gagnés, bouclier = bouclier gagné.
  _allySupportProcs(caster, snap) {
    const sanct = caster.items.includes('sanctuaire_de_lune');
    const ench  = caster.items.includes('enchanteur_rouge');
    const diad  = caster.items.includes('diademe_de_la_reine');
    const reine = diad || caster.items.includes('couronne_de_la_reine');
    if (!sanct && !ench && !reine) return;
    for (const { a, hp, sh } of snap) {
      if (a === caster || !a.isAlive) continue;
      let heal = a.currentHP - hp, shield = (a.shield || 0) - sh;
      // Couronne / Diadème de la Reine : +0,5 % du mana max du lanceur par soin et par bouclier
      if (reine && (heal > 0 || shield > 0)) {
        const boost = Math.floor(caster.maxMana * 0.005);
        if (heal > 0) { const b = a.currentHP; a.currentHP = Math.min(a.maxHP, a.currentHP + boost); heal += a.currentHP - b; }
        if (shield > 0) { a.shield = (a.shield || 0) + boost; shield += boost; }
      }
      if (diad && (heal > 0 || shield > 0)) (a._diadMarks = a._diadMarks || {})[caster.instanceId] = this.globalTurn;
      if (ench && shield > 0) {
        if (!((a.enchanteurUntil || 0) > this.globalTurn)) this.addLog(`${caster.name} — Enchanteur Rouge : ${a.name} gagne +1 attaque de base et +20 dégâts magiques par attaque (2 tours)`);
        a.enchanteurUntil = this.globalTurn + 2;
      }
      if (!sanct || !a.position) continue;
      // Allié (hors lanceur et cible) à ≤ 8 cases de la cible à qui il manque le plus de HP en %
      const hurt = this._getAllies(caster.playerIdx).filter(o => o !== caster && o !== a && o.isAlive && o.position
        && o.currentHP < o.maxHP && this._manhattan(o.position, a.position) <= 8)
        .sort((x, y) => x.currentHP / x.maxHP - y.currentHP / y.maxHP)[0];
      const to = hurt || a;
      if (heal > 0) {
        const before = to.currentHP;
        to.currentHP = Math.min(to.maxHP, to.currentHP + Math.floor(heal * 0.3));
        if (to.currentHP > before) { this.stats.addHeal(caster.id, to.currentHP - before); this.addLog(`${caster.name} — Sanctuaire de Lune : ${to.name} reçoit +${to.currentHP - before} HP`); }
      }
      if (shield > 0) {
        const add = Math.floor(shield * 0.35);
        if (add > 0) { to.shield = (to.shield || 0) + add; this.addLog(`${caster.name} — Sanctuaire de Lune : ${to.name} reçoit un bouclier +${add}`); }
      }
    }
  }

  _recalcBPDShield() {
    // Retire les anciens boucliers BPD de tous les héros
    this.players.forEach(pl => pl.heroes.forEach(h => {
      if ((h.bpdShield || 0) > 0) {
        h.shield = Math.max(0, (h.shield || 0) - h.bpdShield);
        h.bpdShield = 0;
      }
    }));
    // Applique le nouveau bouclier aux alliés à ≤6 cases
    this.players.forEach(pl => pl.heroes.forEach(owner => {
      if (!owner.isAlive || !owner.position || !owner.items.includes('bouclier_protecteur_divin')) return;
      const enemyCount = this._getEnemies(owner.playerIdx)
        .filter(e => e.isAlive && e.position && this._manhattan(owner.position, e.position) <= 6).length;
      if (enemyCount === 0) return;
      const shieldVal = Math.floor(owner.maxHP * 0.015 * enemyCount);
      this._getAllies(owner.playerIdx).forEach(ally => {
        if (ally === owner || !ally.isAlive || !ally.position) return;
        if (this._manhattan(owner.position, ally.position) <= 6) {
          ally.shield = (ally.shield || 0) + shieldVal;
          ally.bpdShield = (ally.bpdShield || 0) + shieldVal;
        }
      });
    }));
  }

  _applyArmorShred(attacker, target, pctPerHit = 0.03, maxPct = 0.20, itemName = 'Épée Cinglante') {
    if (!target.isAlive) return;
    const base     = target.armor + (target.armorShred || 0);  // armure totale sans réductions
    if (base <= 0) return;
    const maxShred = Math.round(base * maxPct);
    const perHit   = Math.max(1, Math.round(base * pctPerHit));
    const current  = target.armorShred || 0;
    const delta    = Math.min(perHit, maxShred - current);
    if (delta > 0) {
      target.armor     -= delta;
      target.armorShred = current + delta;
      this.addLog(`${attacker.name} — ${itemName} : armure ${target.name} −${delta} (${target.armor}% restant, shred ${target.armorShred}/${maxShred})`);
    }
    target.armorShredTurns = 5;
  }

  _applyDamage(target, damage, attacker, dmgType = 'physical', rawDamage = null, _fromCouronne = false) {
    // Arc Multiple (1.7.0) : coups secondaires et leurs effets à l'impact à 60 %
    if (this._splashScale && attacker === this._splashScale && damage > 0) damage = Math.floor(damage * 0.6);
    // Bottes Renforcées (1.7.0) : −10 % des dégâts reçus d'une attaque de base (effets à l'impact compris)
    if (this._aaSource && attacker === this._aaSource && damage > 0 && target.items?.includes('reinforced_boots'))
      damage = Math.floor(damage * 0.9);
    const _preResDmg = damage; // valeur pré-boucliers, utilisée pour passif Catalyseur
    if ((target.invincibleTurnsLeft || 0) > 0) {
      this.addLog(`${target.name} est invincible — dégâts annulés !`);
      return;
    }
    // Passif d'Aegis (Bouclier primordial) : immunité aux dégâts d'un ennemi placé dans le cône
    // du bouclier — c'est la position de l'ennemi qui compte (ou celle de son loup), pas la case
    // touchée par le sort
    if (target.passive === 'aegis_passive' && attacker && attacker.playerIdx !== target.playerIdx) {
      // Pendant un sort : décision reportée à la fin du sort (positions après déplacement), sauf
      // source fixe (loup de Noyala)
      if (this._aegisDeferred && !this._dmgSourcePos) {
        this._aegisDeferred.push([target, damage, attacker, dmgType, rawDamage, _fromCouronne]);
        return;
      }
      const src = this._dmgSourcePos || attacker.position;
      if (src && this._aegisCovers(target, src)) {
        target.aegisBlocks = (target.aegisBlocks || 0) + 1;
        this.addLog(`${target.name} — Bouclier primordial : dégâts de ${attacker.name} bloqués`);
        return;
      }
    }
    // Passif Anneau du Mage Mineur (1.4.0) : +5 AP par dégât magique sur un ennemi en zone de soin (max 10 cumuls)
    if (dmgType === 'magical' && attacker && target.playerIdx !== attacker.playerIdx
        && attacker.items?.includes('minor_mage_ring') && healZoneAt(target.position)
        && (attacker.mageRingStacks || 0) < 10) {
      attacker.mageRingStacks = (attacker.mageRingStacks || 0) + 1;
      attacker.ap += 5;
      this.addLog(`${attacker.name} — Anneau du Mage Mineur : +5 AP (${attacker.mageRingStacks}/10)`);
    }
    // Passif Faucille Spectrale : 1×/tour, toucher un ennemi (sort ou attaque) → +75g ; à 600g → Faucille Noire
    if (attacker && target.playerIdx !== attacker.playerIdx && attacker.items?.includes('faucille_spectrale')
        && attacker === this.currentHero && attacker.faucilleTurn !== this.globalTurn) {
      attacker.faucilleTurn = this.globalTurn;
      attacker.faucilleGold = (attacker.faucilleGold || 0) + 75;
      this._giveGold(attacker, 75);
      this.addLog(`${attacker.name} — Faucille Spectrale : +75g (${attacker.faucilleGold}/600)`);
      if (attacker.faucilleGold >= 600) this._transformItem(attacker, 'faucille_spectrale', 'faucille_noire');
    }
    // Passif Plastron du Diable Immortel : démarre le timer 2 tours globaux après le 1er dégât (ne se réinitialise pas si déjà actif)
    if (damage > 0 && target.items?.includes('plastron_du_diable_immortel') && !(target.plastronDiableTriggerTurn > 0)) {
      target.plastronDiableTriggerTurn = this.globalTurn + 2;
    }
    // Fenino Sort 3 — dégâts sortants réduits de 30%
    if (attacker?.feninoDebuffActive) {
      damage = Math.floor(damage * 0.7);
    }
    // Passif Cupidon : Amour fou — réduit les dégâts de 35% (1.6.3, avant 25%) si on a attaqué le caster au tour dernier
    if (target.passive === 'cupidon_passive' && attacker && target.cupidonAttackedLastTurn.has(attacker.instanceId)) {
      damage = Math.floor(damage * 0.65);
      this.addLog(`${target.name} — Amour fou : dégâts réduits de 35%`);
    }
    // Passif Decigeno : multiplicateur de dégâts
    if (attacker?.decigenoDmgPct) {
      damage = Math.floor(damage * (1 + attacker.decigenoDmgPct / 100));
    }
    // Nova R (Éclipse) : +30 % de dégâts magiques subis par les ennemis de Nova dans la zone choisie
    // (zone à gold + zones de soin de la lane), quelle que soit la source des dégâts
    if (dmgType === 'magical' && damage > 0 && this._novaMagicAmp(target)) {
      damage = Math.floor(damage * (1 + NOVA_ULT_MAGIC_AMP));
    }
    // Masque des Abysses (1.7.0) : +12 % de dégâts magiques subis à ≤ 7 cases d'un porteur ennemi,
    // quelle que soit la source
    if (dmgType === 'magical' && damage > 0 && this._abyssMaskNear(target)) {
      damage = Math.floor(damage * 1.12);
    }
    // Ceinture Runique : tout dégât magique reçu relance l'attente de 2 tours du bouclier
    if (dmgType === 'magical' && damage > 0) target._lastMagicHitTurn = this.globalTurn;
    // Passif Masque de Larme : +2 % de dégâts par tour passé en combat (max 10 %)
    if ((attacker?.masqueStacks || 0) > 0 && attacker.items.includes('masque_de_larme')
        && target.playerIdx !== attacker.playerIdx && damage > 0) {
      damage = Math.floor(damage * (1 + 0.02 * attacker.masqueStacks));
    }
    // Rune Attaque Rapide : +12 % de dégâts sur la cible marquée
    if (attacker?.runeId === 'attaque_rapide' && attacker._r1BonusTarget === target.instanceId && damage > 0) {
      damage = Math.floor(damage * 1.12);
      attacker._r1LastDmgTurn = this.globalTurn;
    }
    // Blason Glorieux (1.7.0) : +7 % de dégâts subis pendant 2 tours après un débuff d'un porteur
    if (damage > 0 && target.debuffContributors && this._getEnemies(target.playerIdx).some(h =>
        h.items.includes('blason_glorieux') && this.globalTurn - (target.debuffContributors[h.id] ?? -99) < 2)) {
      damage = Math.floor(damage * 1.07);
    }
    // Combat (Masque de Larme) : dernier tour global où le héros a infligé ou reçu des dégâts
    if (attacker && target.playerIdx !== attacker.playerIdx && damage > 0) {
      attacker._lastCombatTurn = this.globalTurn;
      target._lastCombatTurn   = this.globalTurn;
    }
    // Passif Flammes de Furie (furie_magique) : +20% dégâts magiques si cible < 40% HP
    if (dmgType === 'magical' && attacker?.items?.includes('furie_magique')
        && target.currentHP < target.maxHP * 0.4) {
      damage = Math.floor(damage * 1.2);
    }
    // Rune Collecteur d'Âme : +20% dégâts si cible < 40% HP max
    if (attacker?.runeId === 'collecteur_dames' && target.currentHP < target.maxHP * 0.4 && damage > 0) {
      damage = Math.floor(damage * 1.2);
    }
    // Rune 16 — Première Touche : activation + 7% dégâts (dès le 1er hit)
    if (attacker && target.playerIdx !== attacker.playerIdx && damage > 0 && attacker.runeId === 'premiere_touche') {
      if (!(attacker.runeCd > 0)) { attacker.runeCd = 4; attacker._r16Active = true; }
      if (attacker._r16Active) damage = Math.floor(damage * 1.07);
    }
    // Rune 14 — Gardien : réduction 30% des dégâts reçus si allié a activé la protection
    if ((target._guardianReductionTurns || 0) > 0) damage = Math.floor(damage * 0.7);
    // Passif Toucher Magique (casque_necrometien) : +1 PM une fois par sort sur dégât magique
    if (dmgType === 'magical' && this._toucherMagiqueReady) {
      this.movementLeft += 1;
      this._toucherMagiqueReady = false;
      this.addLog(`${attacker?.name} — Toucher Magique : +1 PM`);
    }
    // Passif Alternateur de Puissance : 65 dégâts magiques bonus sur cible ennemie (CD 4 tours)
    if (dmgType === 'magical' && attacker?.items?.includes('alternateur_de_puissance')
        && !(attacker.alternateurCooldown > 0) && target.playerIdx !== attacker.playerIdx) {
      attacker.alternateurCooldown = 4;
      const alternateurDmg = this._reduceDmg(65, 'magical', target);
      if (alternateurDmg > 0) {
        this._applyDamage(target, alternateurDmg, attacker, 'magical');
        this.addLog(`${attacker.name} — Alternateur : −${alternateurDmg} dégâts magiques bonus`);
      }
    }
    // Couperet du Démon : réduction d'armure sur chaque coup physique (attaque de base ou sort ;
    // 1.7.0 : plus sur les dégâts magiques ; l'Épée Cinglante est supprimée)
    if (dmgType === 'physical' && attacker && target.playerIdx !== attacker.playerIdx && attacker.items.includes('couperet_du_demon'))
      this._applyArmorShred(attacker, target, 0.06, 0.30, 'Brise Armure');
    // Lame Tueuse de Boucliers (1.7.0) : la cible touchée voit ses boucliers reçus réduits de 50 %
    // pendant 3 tours (le bouclier déjà présent n'est pas touché : voir _shieldCutCheck)
    if (attacker?.items?.includes('lame_tueuse_boucliers') && target.playerIdx !== attacker.playerIdx) {
      if (!((target.shieldCutUntil ?? -1) > this.globalTurn)) target._shieldSeen = target.shield || 0;
      target.shieldCutUntil = this.globalTurn + 3;
    }
    if (target.daggerShield > 0) {
      const absorbed   = Math.min(target.daggerShield, damage);
      target.daggerShield -= absorbed;
      damage              -= absorbed;
    }
    // Épée Ensanglantée (1.7.0) : bouclier sans durée, nourri par le vol de vie en trop
    if ((target.bloodShield || 0) > 0 && damage > 0) {
      const absorbed = Math.min(target.bloodShield, damage);
      target.bloodShield -= absorbed;
      damage             -= absorbed;
    }
    this._shieldCutCheck(target);
    if (target.shield > 0) {
      // Passif Lame Tueuse de Boucliers : dégâts doublés contre le bouclier, normaux contre les HP
      if (attacker?.items?.includes('lame_tueuse_boucliers')) {
        const shieldBefore = target.shield;
        const shieldDmg = Math.min(shieldBefore, damage * 2);
        target.shield -= shieldDmg;
        damage = Math.max(0, damage - shieldBefore);
        if (shieldDmg > 0) this.addLog(`${attacker.name} — Lame Tueuse : bouclier −${shieldDmg}`);
      } else {
        const absorbed = Math.min(target.shield, damage);
        target.shield  -= absorbed;
        damage         -= absorbed;
      }
    }
    // Passif Antimagie (Egnamita) : bouclier antimagie — absorbe uniquement les dégâts magiques entrants
    if (dmgType === 'magical' && target.passive === 'egnamita_passive' && (target.magicShield || 0) > 0 && damage > 0) {
      const _msAbs = Math.min(target.magicShield, damage);
      target.magicShield -= _msAbs;
      damage -= _msAbs;
      if (_msAbs > 0) this.addLog(`${target.name} — Bouclier Antimagie : absorbe ${_msAbs}`);
    }
    // Ceinture Runique (1.7.0) : bouclier contre les dégâts magiques seulement
    if (dmgType === 'magical' && (target.runeShield || 0) > 0 && damage > 0 && target.items?.includes('ceinture_runique')) {
      const _rsAbs = Math.min(target.runeShield, damage);
      target.runeShield -= _rsAbs;
      damage -= _rsAbs;
      this.addLog(`${target.name} — Ceinture Runique : absorbe ${_rsAbs}`);
    }
    // Épée des Morts (1.7.0) : 30 % des dégâts sont différés sur les 3 prochains tours (10 % par tour)
    if (damage > 0 && !this._morteTick && target.items?.includes('epee_des_morts')) {
      const _defer = Math.floor(damage * 0.3);
      if (_defer > 0) {
        const third = Math.floor(_defer / 3);
        const debt = target.morteDebt || [0, 0, 0];
        target.morteDebt = [debt[0] + third, debt[1] + third, debt[2] + _defer - 2 * third];
        damage -= _defer;
      }
    }
    // Combattant Anti-Mage (1.7.0) : des dégâts magiques qui feraient passer sous 30 % des HP max
    // déclenchent un bouclier magique de 200 + 150 % (120 % à distance) de l'AD bonus et +15 % de
    // vol de vie pendant 2 tours ; le bouclier encaisse déjà ces dégâts. Pas de recharge : il peut
    // se redéclencher dès que le précédent est terminé.
    if (dmgType === 'magical' && damage > 0 && target.items?.includes('combattant_antimage')
        && !((target.antimageUntil || 0) > this.globalTurn) && target.currentHP - damage < target.maxHP * 0.3) {
      const bonusAD = Math.max(0, target.ad - this._baseAD(target));
      target.antimageShield = Math.floor(200 + bonusAD * (target.po > 1 ? 1.2 : 1.5));
      target.antimageUntil = this.globalTurn + 2;
      if (!target._antimageLS) { target.lifeSteal = (target.lifeSteal || 0) + 15; target._antimageLS = true; }
      this.addLog(`${target.name} — Combattant Anti-Mage : bouclier magique ${target.antimageShield}, +15% vol de vie`);
    }
    if (dmgType === 'magical' && (target.antimageShield || 0) > 0 && damage > 0) {
      const _amAbs = Math.min(target.antimageShield, damage);
      target.antimageShield -= _amAbs;
      damage -= _amAbs;
    }
    // Poing de Rage (1.7.0) : des dégâts qui feraient passer sous 30 % des HP max déclenchent un
    // bouclier de 60 % des HP max (CD 8 tours), qui encaisse déjà ces dégâts
    if (damage > 0 && target.items?.includes('poing_de_rage') && !(target.poingShield > 0)
        && this.globalTurn >= (target.poingCdTurn || 0) && target.currentHP - damage < target.maxHP * 0.3) {
      target.poingShield = Math.floor(target.maxHP * 0.6);
      target.poingShieldStep = Math.ceil(target.poingShield / 3);
      target.poingCdTurn = this.globalTurn + 8;
      this.addLog(`${target.name} — Poing de Rage : bouclier ${target.poingShield} !`);
    }
    if ((target.poingShield || 0) > 0 && damage > 0) {
      const _psAbs = Math.min(target.poingShield, damage);
      target.poingShield -= _psAbs;
      damage -= _psAbs;
    }
    if (attacker && target.playerIdx !== attacker.playerIdx && damage > 0) {
      attacker.dealtDamageLastTurn = true;
      attacker._lastHitEnemyTurn = this.globalTurn;   // Lame de Nargoth — Embuscade (1.7.0)
      this.stats.addDamage(attacker.id, damage, dmgType);
      // Contribution tracking pour les assistances
      if (!target.damageContributors) target.damageContributors = {};
      target.damageContributors[attacker.id] = this.globalTurn;

      // ── Rune 4 — Le Conquérant : stacks AD/AP ──────────────
      if (attacker.runeId === 'le_conquerant') {
        if ((attacker._r4Stacks || 0) < 6) {
          attacker._r4Stacks = (attacker._r4Stacks || 0) + 1;
          attacker.ad += 5; attacker.ap += 5;
          if (attacker._r4Stacks === 6 && !attacker._r4LifestealActive) {
            attacker._r4LifestealActive = true;
            attacker.lifeSteal += 15;
            this.addLog(`${attacker.name} — Le Conquérant : max stacks ! +15% vol de vie`);
          } else {
            this.addLog(`${attacker.name} — Le Conquérant : ${attacker._r4Stacks}/6 stacks (+5 AD +5 AP)`);
          }
        }
      }


      // ── Rune 10 — Vitesse de l'Assassin : tracker dégâts par cible ──
      if (attacker.runeId === 'vitesse_assassin' && !(attacker.runeCd > 0)) {
        attacker._r10DmgToTarget[target.instanceId] = (attacker._r10DmgToTarget[target.instanceId] || 0) + damage;
        if (attacker._r10DmgToTarget[target.instanceId] >= target.maxHP * 0.25) {
          this.movementLeft += 2;
          attacker.spells.slice(0, 2).forEach(sp => {
            if ((attacker.cooldowns[sp.id] || 0) > 0) attacker.cooldowns[sp.id] = Math.max(0, attacker.cooldowns[sp.id] - 2);
          });
          this.addLog(`${attacker.name} — Vitesse de l'Assassin : +2 PM, −2 CD sur les sorts de base !`);
          attacker.runeCd = 4;
          attacker._r10DmgToTarget[target.instanceId] = -999999;
        }
      }

      // ── Rune 16 — Première Touche : 7% dégâts + or ──────────
      if (attacker.runeId === 'premiere_touche') {
        if (!(attacker.runeCd > 0)) { attacker.runeCd = 4; attacker._r16Active = true; }
        if (attacker._r16Active) {
          const _pt16Gold = Math.floor(damage * 0.75);
          if (_pt16Gold > 0) { this._giveGold(attacker, _pt16Gold); this.addLog(`${attacker.name} — Première Touche : +${_pt16Gold}g`); }
        }
      }
    }

    // ── Rune 14 — Gardien : tracker dégâts reçus par les alliés ──
    if (damage > 0 && attacker && target.playerIdx !== (attacker?.playerIdx ?? -1)) {
      this._turnDmgReceived = this._turnDmgReceived || {};
      this._turnDmgReceived[target.instanceId] = (this._turnDmgReceived[target.instanceId] || 0) + damage;
      const _guardianAllies = this._getAllies(target.playerIdx).filter(a =>
        a !== target && a.isAlive && a.position && target.position &&
        a.runeId === 'gardien' && !(a.runeCd > 0) &&
        this._manhattan(a.position, target.position) < 5
      );
      if (_guardianAllies.length > 0 && this._turnDmgReceived[target.instanceId] > target.maxHP * 0.25) {
        const _guard = _guardianAllies[0];
        target._guardianReductionTurns = Math.max(target._guardianReductionTurns || 0, 3);
        _guard.runeCd = 5;
        this.addLog(`${_guard.name} — Gardien : ${target.name} protégé (−30% dégâts, 3 tours)`);
      }
    }

    if (attacker && target.playerIdx !== attacker.playerIdx && damage > 0) {
      // Passif Révolver d'Or — Collecte : 35% des dégâts → or
      if (attacker.items?.includes('revolver_d_or')) {
        const collecteGold = Math.floor(damage * 0.35);
        if (collecteGold > 0) {
          this._giveGold(attacker, collecteGold);
          this.addLog(`${attacker.name} — Collecte : +${collecteGold}g`);
        }
      }
      // Passif Écho du Cœur : 35% des dégâts infligés accumulés en charges
      if (attacker.items?.includes('echo_du_coeur')) {
        attacker.echoDuCoeurCharges = Math.min(250, (attacker.echoDuCoeurCharges || 0) + Math.floor(_preResDmg * 0.35));   // 1.7.0 : max 250
      }
    }
    if (attacker?.lifeSteal > 0) {
      const lifeHeal = Math.floor(damage * attacker.lifeSteal / 100 * (attacker.hemorrhageTurns > 0 ? 0.5 : 1));
      const _hpBefore = attacker.currentHP;
      attacker.currentHP = Math.min(attacker.maxHP, attacker.currentHP + lifeHeal);
      // Écran de fin / statistiques : soin réellement rendu (rien si le héros est déjà à pleine vie)
      this.stats.addHeal(attacker.id, attacker.currentHP - _hpBefore);
      // Épée Ensanglantée (1.7.0) : le vol de vie au-delà des HP max devient un bouclier (max 345)
      const _overHeal = lifeHeal - (attacker.currentHP - _hpBefore);
      if (_overHeal > 0 && attacker.items?.includes('epee_ensanglantee')) {
        const _add = Math.min(_overHeal, 345 - (attacker.bloodShield || 0));
        if (_add > 0) {
          attacker.bloodShield = (attacker.bloodShield || 0) + _add;
          this.addLog(`${attacker.name} — Épée Ensanglantée : bouclier +${_add} (${attacker.bloodShield})`);
        }
      }
    }
    // Couronne du Gladiateur (1.7.0) : le porteur protège UN allié, le plus proche de lui à ≤ 6 cases ;
    // 14 % des dégâts (avant résistances) lui sont redirigés (avant : 20 %, tous les alliés, sans portée)
    if (!_fromCouronne && damage > 0 && target.position && target.isAlive !== false) {
      const _wearer = this.players[target.playerIdx].heroes.filter(h =>
        h !== target && h.isAlive !== false && h.items?.includes('couronne_du_gladiateur') && this._gladiatorWard(h) === target
      ).sort((a, b) => this._manhattan(target.position, a.position) - this._manhattan(target.position, b.position))[0];
      if (_wearer) {
        const _redirectRaw = Math.floor(damage * 0.14);
        if (_redirectRaw > 0) {
          damage -= _redirectRaw;
          const _redirectDmg = this._reduceDmg(_redirectRaw, dmgType, _wearer);
          if (_redirectDmg > 0) {
            this._applyDamage(_wearer, _redirectDmg, attacker, dmgType, null, true);
            this.addLog(`${_wearer.name} — Couronne du Gladiateur : absorbe ${_redirectDmg} dégâts pour ${target.name}`);
          }
        }
      }
    }
    // Couronne du Gladiateur (1.7.0) : le porteur est soigné de 12 % des dégâts infligés par l'allié protégé
    if (damage > 0 && attacker && attacker.playerIdx !== target.playerIdx && attacker.position) {
      for (const w of this.players[attacker.playerIdx].heroes) {
        if (w === attacker || !w.isAlive || !w.items?.includes('couronne_du_gladiateur') || this._gladiatorWard(w) !== attacker) continue;
        const _gh = this._itemHeal(w, Math.floor(damage * 0.12));
        if (_gh > 0) this.addLog(`${w.name} — Couronne du Gladiateur : +${_gh} HP`);
      }
    }
    if (damage > 0) target.tookDmgThisGlobalTurn = true;
    target.currentHP -= damage;
    // Diadème de la Reine (1.7.0) : soin de 0,8 % du mana max du porteur si l'allié touché a été soigné ou
    // protégé par lui lors des 2 derniers tours (≤ 8 cases, 3 tours de recharge par allié)
    if (damage > 0 && target.currentHP > 0 && target.position && target._diadMarks) {
      for (const w of this.players[target.playerIdx].heroes) {
        if (w === target || !w.isAlive || !w.position || !w.items?.includes('diademe_de_la_reine')) continue;
        if ((target._diadMarks[w.instanceId] ?? -99) < this.globalTurn - 2) continue;
        if ((target._diadCd?.[w.instanceId] ?? -99) > this.globalTurn || this._manhattan(w.position, target.position) > 8) continue;
        (target._diadCd = target._diadCd || {})[w.instanceId] = this.globalTurn + 3;
        const _dh = this._itemHeal(target, Math.floor(w.maxMana * 0.008));
        if (_dh > 0) this.addLog(`${w.name} — Diadème de la Reine : ${target.name} +${_dh} HP`);
      }
    }
    // Masque du Dieu de la Guerre : l'AD suit les HP manquants
    if (damage > 0 && target.items?.includes('masque_dieu_guerre') && target.currentHP > 0) this._recalcDynamicStats(target);
    // Passif Points de rage (Sinys) : 55% (1.6.3, avant 35%) des dégâts encaissés alimentent la rage (sans cap)
    if (damage > 0 && target.passive === 'sinys_passive')
      target.currentMana = (target.currentMana || 0) + Math.floor(damage * 0.55);
    // Passif Antimagie (Egnamita) : 35% des dégâts magiques infligés → bouclier antimagie
    if (dmgType === 'magical' && damage > 0 && attacker?.passive === 'egnamita_passive' && attacker?.playerIdx !== target?.playerIdx) {
      const _msGain = Math.floor(damage * 0.35);
      if (_msGain > 0) {
        attacker.magicShield = (attacker.magicShield || 0) + _msGain;
        this.addLog(`${attacker.name} — Antimagie : +${_msGain} bouclier antimagie`);
      }
    }
    // Passif Catalyseur Noir / Bâton d'Ancienneté : X% des dégâts pré-boucliers → mana
    if (_preResDmg > 0 && attacker && attacker.playerIdx !== target.playerIdx && target.items) {
      const _catPct = target.items.includes('baton_anciennete') ? 0.30 : target.items.includes('catalyseur_noir') ? 0.20 : 0;
      if (_catPct > 0) {
        const manaGain = Math.floor(_preResDmg * _catPct);
        if (manaGain > 0) {
          target.currentMana = Math.min(target.maxMana, (target.currentMana || 0) + manaGain);
          this.addLog(`${target.name} — Passif Catalyseur : +${manaGain} mana`);
        }
      }
    }
    // Passif Sceptre de Glace : dégâts magiques de sort → slow -1 PM (max 2 stacks / cible)
    if (dmgType === 'magical' && _preResDmg > 0 && this._spellDmgContext
        && attacker && attacker.playerIdx !== target.playerIdx && attacker.items?.includes('sceptre_de_glace')) {
      if (!target.sceptreGlaceStacks) target.sceptreGlaceStacks = 0;
      if (target.sceptreGlaceStacks < 2) {
        target.sceptreGlaceStacks++;
        target.statusEffects = target.statusEffects || [];
        target.statusEffects.push({ type: 'slow', pmReduction: 1, turns: 1, label: 'Sceptre de Glace', fromSceptre: true });
        this.addLog(`${target.name} — Sceptre de Glace : ralenti de 1 PM (${target.sceptreGlaceStacks}/2)`);
      }
    }
    // Passif Oeil Démoniaque : 7% des dégâts magiques en dégâts bruts supplémentaires
    if (dmgType === 'magical' && damage > 0 && attacker?.items?.includes('oeil_demoniaque')
        && target.playerIdx !== attacker.playerIdx) {
      const oeildRaw = Math.floor(damage * 0.07);
      if (oeildRaw > 0) {
        this._applyDamage(target, oeildRaw, attacker, 'raw');
        this.addLog(`${attacker.name} — Oeil Démoniaque : −${oeildRaw} dégâts bruts`);
      }
    }
    // Passif Dernier Recours (Sceptre de l'Ange)
    if (target.currentHP > 0 && target.currentHP < target.maxHP * 0.30
        && target.items?.includes('sceptre_ange')
        && (target.dernierRecoursCooldownTurn || 0) <= this.globalTurn) {
      const shieldAmt = Math.floor(target.maxMana * 0.18);   // 1.7.0 : avant 100 % du mana actuel
      if (shieldAmt > 0) {
        target.shield = Math.max(target.shield || 0, shieldAmt);
        target.shieldTurnsLeft = Math.max(target.shieldTurnsLeft || 0, 3);
        target.dernierRecoursCooldownTurn = this.globalTurn + 8;
        this.addLog(`${target.name} — Dernier Recours : bouclier +${shieldAmt} (3 tours) !`);
      }
    }
    // Passif Plastron Brûlant / Armure de Stal'noth : hémorragie sur l'attaquant
    if (dmgType === 'physical' && damage > 0 && attacker && attacker.isAlive && attacker.playerIdx !== target.playerIdx) {
      if (target.items?.includes('plastron_brulant') || target.items?.includes('armure_de_stalnoth')) {
        attacker.hemorrhageTurns = Math.max(attacker.hemorrhageTurns || 0, 1);
        this.addLog(`${target.name} — Passif : ${attacker.name} subit Hémorragie !`);
      }
    }
    // Armure de Stal'noth : renvoie 5 + 33 % de l'Armure en dégâts magiques à l'attaquant (1.7.1 ;
    // 1.7.0 : 20 + 2×Armure ; la Boule de Piques n'a plus de passif)
    if (dmgType === 'physical' && damage > 0 && attacker && attacker.isAlive && attacker.playerIdx !== target.playerIdx) {
      if (target.items?.includes('armure_de_stalnoth')) {
        const reflectDmg = this._reduceDmg(Math.floor(5 + 0.33 * Math.max(0, target.armor)), 'magical', attacker);
        if (reflectDmg > 0) {
          this._applyDamage(attacker, reflectDmg, null, 'magical');
          this.addLog(`${target.name} — Passif : renvoi ${reflectDmg} dégâts à ${attacker.name}`);
        }
      }
    }
    // Passif Révolver d'Or — Exécution : cible à ≤5% HP max → mort immédiate
    if (attacker && attacker.items?.includes('revolver_d_or') && target.playerIdx !== attacker.playerIdx
        && target.currentHP > 0 && target.currentHP <= Math.floor(target.maxHP * 0.05)) {
      this.addLog(`${attacker.name} — Exécution : ${target.name} éliminé !`);
      target.currentHP = 0;
    }
    if (target.currentHP <= 0 && target.isAlive !== false) {
      target.currentHP = 0;
      target.isAlive   = false;
      target.position  = null;
      this.addLog(`💀 ${target.name} (J${target.playerIdx + 1}) éliminé !`);
      // KDA
      target.deaths = (target.deaths || 0) + 1;
      if (attacker) attacker.kills = (attacker.kills || 0) + 1;
      {
        const ASSIST_WINDOW = 3;
        const assisters = new Set();
        for (const [hId, turn] of Object.entries(target.damageContributors || {})) {
          if (this.globalTurn - turn <= ASSIST_WINDOW && hId !== attacker?.id) assisters.add(hId);
        }
        for (const [hId, turn] of Object.entries(target.debuffContributors || {})) {
          if (this.globalTurn - turn <= ASSIST_WINDOW && hId !== attacker?.id) assisters.add(hId);
        }
        if (attacker) {
          for (const [hId, turn] of Object.entries(attacker.buffedBy || {})) {
            if (this.globalTurn - turn <= ASSIST_WINDOW && hId !== attacker.id) assisters.add(hId);
          }
        }
        assisters.delete(target.id);
        this.players.flatMap(p => p.heroes).forEach(h => {
          if (h && assisters.has(h.id) && h.playerIdx === attacker?.playerIdx) {
            h.assists = (h.assists || 0) + 1;
          }
        });
      }
      // Épée des Morts (1.7.0) : porteurs adverses qui ont tué ou blessé la victime récemment
      this._morteOnDeath(target, attacker);
      if (attacker) {
        this._giveGold(attacker, KILL_GOLD);
        this.addLog(`+${KILL_GOLD}g pour ${attacker.name} (kill)`);
        if (attacker.passive === 'skjer_passive') {
          attacker.currentMana = attacker.maxMana;
          this.movementLeft    = attacker.pm;
          Object.keys(attacker.cooldowns).forEach(id => { attacker.cooldowns[id] = 0; });
          Object.keys(this.spellsUsed).forEach(id => { this.spellsUsed[id] = false; });
          this.autoAttacksUsed = 0;
          attacker._skjerPassiveFired = true;
          this.addLog(`${attacker.name} — Passif : Mana, PM et cooldowns remis à zéro !`);
        }
      }
    }
  }

  // ============================================================
  // HELPERS
  // ============================================================

  _brownCandidates() {
    const occupied = new Set(this.brownSpots.map(s => `${s.x},${s.y}`));
    this.players.forEach(p => p.heroes.forEach(h => {
      if (h.position) occupied.add(`${h.position.x},${h.position.y}`);
    }));
    const cells = [];
    for (let x = 1; x < MAP_SIZE - 1; x++)
      for (let y = 1; y < MAP_SIZE - 1; y++) {
        const key = `${x},${y}`;
        if (isWall(x, y)) continue;
        if (ZONE_CELL_SET.has(key)) continue;
        if (HEAL_ZONE_CELL_SET.has(key)) continue;   // patch 1.4.0 : jamais sur une zone de soin
        if (occupied.has(key)) continue;
        cells.push({ x, y });
      }
    return cells;
  }

  // Côté de la carte d'une case (patch 1.4.0) : 0 = gauche (x ≤ 14), 1 = droite (x ≥ 15)
  _brownSide(p) { return p.x < MAP_SIZE / 2 ? 0 : 1; }

  // Patch 1.4.0 : autant de cases de chaque côté. En début de partie, les cases de gauche sont
  // tirées au hasard et celles de droite sont leur miroir (x → 29 − x) ; si le miroir n'est pas
  // libre, une case libre au hasard du côté droit.
  _generateBrownSpots(count) {
    this.brownSpots = [];
    const half = Math.floor(count / 2);
    for (let i = 0; i < half; i++) {
      const left = this._brownCandidates().filter(c => this._brownSide(c) === 0);
      if (!left.length) break;
      const pick = left[Math.floor(this.rng.next() * left.length)];
      this.brownSpots.push({ ...pick });
    }
    for (const s of this.brownSpots.slice()) {
      const right = this._brownCandidates().filter(c => this._brownSide(c) === 1);
      if (!right.length) break;
      const mirror = right.find(c => c.x === MAP_SIZE - 1 - s.x && c.y === s.y);
      this.brownSpots.push({ ...(mirror || right[Math.floor(this.rng.next() * right.length)]) });
    }
  }

  // Une case de butin vient d'être prise (par un héros ou un loup en `from`) : elle réapparaît du
  // MÊME côté de la carte, à au moins 5 cases (Manhattan) de `from` ; s'il n'y a aucune case assez
  // loin, la plus éloignée de ce côté.
  _respawnBrownSpot(idx, from) {
    const side = this._brownSide(this.brownSpots[idx]);
    const sameSide = this._brownCandidates().filter(c => this._brownSide(c) === side);
    if (!sameSide.length) { this.brownSpots.splice(idx, 1); return; }
    const far = sameSide.filter(c => this._manhattan(c, from) >= 5);
    const pick = far.length
      ? far[Math.floor(this.rng.next() * far.length)]
      : sameSide.reduce((a, b) => (this._manhattan(b, from) > this._manhattan(a, from) ? b : a));
    this.brownSpots[idx] = { ...pick };
  }

  // Ligne de vue — Bresenham. Murs et héros (sauf from/to) bloquent.
  // Mur de haine (Sharagoth) : ne bloque que l'équipe adverse (celui qui regarde = héros en `from`).
  _hasLineOfSight(from, to, blockHeroes = true) {
    if (from.x === to.x && from.y === to.y) return true;
    const _viewer = this.getHeroAt(from.x, from.y) || this.currentHero;
    const _hateWalls = (this.hateWalls || []).filter(w => !_viewer || w.ownerPlayerIdx !== _viewer.playerIdx);
    let x = from.x, y = from.y;
    const dx = Math.abs(to.x - x), dy = Math.abs(to.y - y);
    const sx = to.x > x ? 1 : -1, sy = to.y > y ? 1 : -1;
    let err = dx - dy;
    while (true) {
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 <  dx) { err += dx; y += sy; }
      if (x === to.x && y === to.y) return true;
      if (isWall(x, y)) return false;
      if (blockHeroes && this.getHeroAt(x, y)) return false;
      if (_hateWalls.some(w => w.cells.some(c => c.x === x && c.y === y))) return false;
      // Mur Astral (Nova) : un mur normal pour l'équipe adverse, transparent pour ses alliés
      if (_viewer && this._novaWallBlocks(x, y, _viewer.playerIdx)) return false;
    }
  }

  _checkBombZone(hero) {
    if (!hero.isAlive || !hero.position) return;
    this.bombZones.forEach(bz => {
      if (!hero.isAlive) return;
      if (hero.playerIdx !== bz.caster.playerIdx && Math.abs(hero.position.x - bz.cx) + Math.abs(hero.position.y - bz.cy) <= bz.radius) {
        const raw = Math.floor(bz.baseDamage + bz.caster.ad * bz.adRatio);
        const dmg = this._reduceDmg(raw, 'physical', hero, bz.caster.armorPenPct || 0);
        this._applyDamage(hero, dmg, bz.caster, 'physical');
        this.addLog(`${hero.name} — Zone de bombardement : −${dmg} HP`);
      }
    });
  }

  _applyGelure(attacker, primaryTarget, totalDmg) {
    // Slow primary target
    (primaryTarget.statusEffects = primaryTarget.statusEffects || []).push({ type: 'slow', pmReduction: 2 });
    this.addLog(`${primaryTarget.name} — Gelure : −2 PM au prochain tour`);
    // Zone based on attacker armor (capped at 40%)
    const armorVal = Math.min(40, attacker.armor);
    const radius = armorVal >= 30 ? 2 : armorVal >= 20 ? 1 : 0;
    if (radius > 0 && primaryTarget.position) {
      const splashDmg = Math.max(1, Math.floor(totalDmg * 0.15));
      this._getEnemies(attacker.playerIdx).forEach(e => {
        if (e === primaryTarget || !e.isAlive || !e.position) return;
        if (this._manhattan(primaryTarget.position, e.position) <= radius) {
          const reduced = this._reduceDmg(splashDmg, 'physical', e);
          this._applyDamage(e, reduced, attacker, 'physical');
          (e.statusEffects = e.statusEffects || []).push({ type: 'slow', pmReduction: 2 });
          this.addLog(`${e.name} — Gelure (zone) : −${reduced} HP, −2 PM`);
        }
      });
    }
  }

  _transformItem(hero, fromId, toId) {
    const idx = hero.items.indexOf(fromId);
    if (idx === -1) return;
    Object.entries(EQUIPMENT[fromId].stats).forEach(([k, v]) => { hero[k] = (hero[k] || 0) - v; });
    Object.entries(EQUIPMENT[toId].stats).forEach(([k, v]) => { hero[k] = (hero[k] || 0) + v; });
    // Les PV max gagnés à la transformation sont aussi ajoutés aux PV actuels (comme à l'achat)
    const _hpGain = (EQUIPMENT[toId].stats.maxHP || 0) - (EQUIPMENT[fromId].stats.maxHP || 0);
    if (_hpGain > 0) hero.currentHP = Math.min(hero.maxHP, hero.currentHP + _hpGain);
    hero.currentMana = Math.min(hero.currentMana, hero.maxMana);   // objets T4 : 1000 de mana au total (1.7.0)
    hero.items[idx] = toId;
    this.addLog(`✨ ${hero.name} — ${EQUIPMENT[fromId].name} se transforme en ${EQUIPMENT[toId].name} !`);
  }

  // Lame de Nargoth — Embuscade (1.7.0) : 50 + 3 × réduction d'armure fixe (_armorPenFlat) en magiques
  _nargothAmbush(attacker, target) {
    const dmg = this._reduceDmg(Math.floor(50 + 3 * this._armorPenFlat(attacker)), 'magical', target);
    if (dmg > 0) { this._applyDamage(target, dmg, attacker, 'magical'); this.addLog(`${attacker.name} — Lame de Nargoth : embuscade −${dmg} dégâts magiques`); }
  }

  // Canon de Feu (1.7.0) : 40 dégâts magiques sur la cible de l'attaque chargée
  _canonHit(attacker, target) {
    const dmg = this._reduceDmg(40, 'magical', target);
    if (dmg > 0) { this._applyDamage(target, dmg, attacker, 'magical'); this.addLog(`${attacker.name} — Canon de Feu : −${dmg} dégâts magiques`); }
  }

  // Lame Électrique : déclenchée par l'énergie (1.7.0, avant : CD 1 tour)
  _applyLameElectrique(attacker, primaryTarget) {
    const SPLASH_RANGE = 6;
    const SPLASH_DMG = 80;   // patch 1.3 : 250 → 80, CD 3 → 1
    const allEnemies = this._getEnemies(attacker.playerIdx).filter(e => e.isAlive && e.position);
    const splashTargets = allEnemies.filter(e =>
      e !== primaryTarget && this._manhattan(primaryTarget.position, e.position) <= SPLASH_RANGE
    );
    if (!splashTargets.length) return;
    splashTargets.forEach(e => {
      const dmg = this._reduceDmg(SPLASH_DMG, 'magical', e, 0);
      this._applyDamage(e, dmg, attacker, 'magical');
      this.addLog(`${e.name} — Lame Électrique : −${dmg} dégâts magiques`);
    });
    this._checkGameOver();
  }

  _applyLameEauDamage(zone) {
    const hit = this._getEnemies(zone.playerIdx).filter(e =>
      e.isAlive && Math.abs(e.position.x - zone.cx) <= 1 && Math.abs(e.position.y - zone.cy) <= 1
      && !zone.damagedThisTurn.has(e.id)
    );
    hit.forEach(e => {
      zone.damagedThisTurn.add(e.id);
      const raw = Math.floor(zone.baseDamage + zone.caster.ad * zone.adRatio);
      const dmg = this._reduceDmg(raw, 'physical', e, zone.caster.armorPenPct || 0);
      this._applyDamage(e, dmg, zone.caster, 'physical');
      this.addLog(`${e.name} — Lame d'eau : −${dmg} HP`);
    });
    if (hit.length) this._checkGameOver();
  }

  _checkLameEauZone(hero) {
    if (!hero?.position || !this.lameEauZones?.length) return;
    this.lameEauZones.forEach(zone => {
      if (zone.playerIdx === hero.playerIdx) return;
      if (!hero.isAlive) return;
      if (zone.damagedThisTurn.has(hero.id)) return;
      if (Math.abs(hero.position.x - zone.cx) <= 1 && Math.abs(hero.position.y - zone.cy) <= 1) {
        zone.damagedThisTurn.add(hero.id);
        const raw = Math.floor(zone.baseDamage + zone.caster.ad * zone.adRatio);
        const dmg = this._reduceDmg(raw, 'physical', hero, zone.caster.armorPenPct || 0);
        this._applyDamage(hero, dmg, zone.caster, 'physical');
        this.addLog(`${hero.name} — Lame d'eau (entrée) : −${dmg} HP`);
        this._checkGameOver();
      }
    });
  }

  _checkTrap(hero, pathSteps = null) {
    if (!hero || !hero.position) return;
    // Lame d'eau : déclenchement à l'entrée
    this._checkLameEauZone(hero);
    // Correctif de plantage : la Lame d'eau a pu tuer le héros (plus de position)
    if (!hero.position) return;
    const idx = this.traps.findIndex(t =>
      t.x === hero.position.x && t.y === hero.position.y && t.playerIdx !== hero.playerIdx
    );
    if (idx !== -1) {
      const trap  = this.traps[idx];
      const owner = trap.ownerHero;
      const raw   = trap.baseDamage + owner.ad * (trap.adRatio || 0) + owner.ap * (trap.apRatio || 0);
      const dmg   = this._reduceDmg(raw, trap.damageType, hero);
      this._applyDamage(hero, dmg, owner);
      const dmgLabel = trap.damageType === 'physical' ? 'dégâts physiques' : 'dégâts magiques';
      this.addLog(`${hero.name} déclenche un piège de ${owner.name} — ${dmg} ${dmgLabel} !`);
      if (!trap.permanent) this.traps.splice(idx, 1);
      this._checkGameOver();
      if (this.ui) this.ui.refresh();
    }
    // Glyphe de Douleur : déclenchement à l'entrée (appelé ici pour couvrir tous les déplacements)
    if (hero.isAlive) this._checkGlyph(hero, pathSteps);
    // Loups de Noyala ennemis : arriver à côté d'un loup (ou sur sa case) le fait exploser
    if (hero.isAlive) this._checkWolvesNear(hero);
    // Portails de Nova : arriver sur un portail mène à l'autre (appelé ici pour tous les déplacements)
    if (hero.isAlive && hero.position) this._novaCheckPortal(hero);
    // Plantes de Penelope (1.7.0) : cases traversées ou d'arrivée
    if (hero.isAlive && hero.position) this._checkPenelopePlants(hero, pathSteps);
    // Quackshot (1.7.0) : marques perdues à 12 cases ou plus (après tout déplacement)
    this._quackRangeCheck();
  }

  // Passif de Quackshot (1.7.0) : une marque disparaît dès que l'ennemi marqué est à 12 cases ou
  // plus de Quackshot (Manhattan)
  _quackRangeCheck() {
    for (const p of this.players) for (const q of p.heroes) {
      if (q.passive !== 'quackshot_passive' || !q.position) continue;
      for (const id of Object.keys(q.quackshotCharges || {})) {
        const e = this._getEnemies(q.playerIdx).find(h => h.instanceId === id);
        if (e?.position && this._manhattan(q.position, e.position) < 12) continue;
        delete q.quackshotCharges[id];
        if (e) this.addLog(`${q.name} — Marque perdue : ${e.name} est trop loin`);
      }
    }
  }

  // ── Patch 1.7.0 — héros ────────────────────────────────────

  _heroByInstance(id) {
    for (const p of this.players) for (const h of p.heroes) if (h.instanceId === id) return h;
    return null;
  }

  // Plantes de Penelope : un allié qui passe dessus est soigné (130 + 0,3 AD + 0,3 AP de Penelope,
  // seulement s'il lui manque des HP) et la plante disparaît ; un ennemi la détruit et perd 2 PM
  // (tout de suite si c'est son tour, sinon à son prochain tour).
  _checkPenelopePlants(hero, pathSteps = null) {
    if (!this.penelopePlants?.length || !hero?.position) return;
    const cells = pathSteps ? pathSteps.map(s => ({ x: s.i % MAP_SIZE, y: Math.floor(s.i / MAP_SIZE) })) : [];
    cells.push({ ...hero.position });
    const seen = new Set();
    for (const c of cells) {
      const k = `${c.x},${c.y}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const idx = this.penelopePlants.findIndex(p => p.x === c.x && p.y === c.y);
      if (idx === -1) continue;
      const plant = this.penelopePlants[idx];
      const owner = this._heroByInstance(plant.ownerId);
      if (plant.playerIdx === hero.playerIdx) {
        if (!owner || hero.currentHP >= hero.maxHP) continue;
        this.penelopePlants.splice(idx, 1);
        const raw = Math.floor(130 + owner.ad * 0.3 + this._effectiveAP(owner) * 0.3);
        const before = hero.currentHP;
        hero.currentHP = Math.min(hero.maxHP, hero.currentHP
          + Math.floor(raw * (hero.hemorrhageTurns > 0 ? 0.5 : 1) * (1 + (hero.healEfficiency || 0) / 100)));
        const healed = hero.currentHP - before;
        this.stats.addHeal(owner.id, healed);
        this.addLog(`${hero.name} — Plante de ${owner.name} : +${healed} HP`);
      } else {
        this.penelopePlants.splice(idx, 1);
        if (this.currentHero === hero) {
          const red = (hero.items?.includes('poing_de_rage') || hero.items?.includes('lame_hachoir')) ? 1 : 0;
          const lost = Math.min(this.movementLeft, Math.max(0, 2 - red));
          this.movementLeft -= lost;
          this.addLog(`${hero.name} détruit une plante de ${owner?.name ?? 'Penelope'} — −${lost} PM`);
        } else {
          (hero.statusEffects = hero.statusEffects || []).push({ type: 'slow', pmReduction: 2, turns: 1 });
          this.addLog(`${hero.name} détruit une plante de ${owner?.name ?? 'Penelope'} — perd 2 PM au prochain tour`);
        }
      }
    }
  }

  // Boule de vent de Taarav : là où le dernier Q l'a envoyée, sinon sur Taarav
  _taaravBallPos(hero) {
    return hero.taaravBall || hero.position || null;
  }

  // Rage d'Onys : +gain, plafonnée au maximum de la barre
  _onysAddRage(hero, gain) {
    if (hero?.passive !== 'onys_passive' || !hero.isAlive) return;
    hero.currentMana = Math.min(hero.maxMana, (hero.currentMana || 0) + gain);
  }

  // Onys — fin de Folie de rage : retire +AD, +PM et +HP max
  _onysREnd(hero) {
    const b = hero.onysRBonus;
    if (!b) return;
    hero.ad -= b.ad;
    hero.pm -= b.pm;
    hero.maxHP -= b.hp;
    hero.currentHP = Math.min(hero.currentHP, hero.maxHP);
    hero.onysRBonus = null;
    hero.onysRTurns = 0;
    this.addLog(`${hero.name} — Folie de rage terminée`);
  }

  // Attire un héros case par case vers (tx, ty), au plus maxSteps cases, sans traverser murs ni
  // héros ; renvoie le nombre de cases parcourues
  _pullToward(hero, tx, ty, maxSteps) {
    let moved = 0;
    for (let step = 0; step < maxSteps; step++) {
      if (!hero.position) break;
      const dx = tx - hero.position.x, dy = ty - hero.position.y;
      if (Math.abs(dx) + Math.abs(dy) <= 1) break;
      const opts = Math.abs(dx) >= Math.abs(dy)
        ? [{ x: Math.sign(dx), y: 0 }, { x: 0, y: Math.sign(dy) }]
        : [{ x: 0, y: Math.sign(dy) }, { x: Math.sign(dx), y: 0 }];
      const next = opts.map(o => ({ x: hero.position.x + o.x, y: hero.position.y + o.y }))
        .find(c => (c.x !== hero.position.x || c.y !== hero.position.y)
          && !this._wallFor(c.x, c.y, hero) && !this.getHeroAt(c.x, c.y));
      if (!next) break;
      hero.position = next;
      moved++;
    }
    return moved;
  }

  // Lame Tueuse de Boucliers (1.7.0) : tout bouclier gagné pendant la réduction ne compte qu'à moitié.
  // _shieldSeen = bouclier connu au dernier contrôle ; on ne divise que la hausse depuis.
  _shieldCutCheck(hero = null) {
    const list = hero ? [hero] : this.players.flatMap(p => p.heroes);
    for (const h of list) {
      if (!((h.shieldCutUntil ?? -1) > this.globalTurn)) continue;
      const cur = h.shield || 0, seen = h._shieldSeen || 0;
      if (cur > seen) {
        h.shield = seen + Math.floor((cur - seen) / 2);
        this.addLog(`${h.name} — Lame Tueuse : bouclier reçu réduit de 50% (−${cur - h.shield})`);
      }
      if (h._shieldSeen !== h.shield) h._shieldSeen = h.shield || 0;
    }
  }

  _feninoRCheckAdjacent(hero) {
    if (!hero.feninoRActive || !hero.position) return;
    if (!hero.feninoRTagged) hero.feninoRTagged = new Set();
    this._getEnemies(hero.playerIdx).forEach(e => {
      if (!e.isAlive || !e.position) return;
      if (this._chebyshev(hero.position, e.position) <= 1) hero.feninoRTagged.add(e.instanceId);
    });
  }

  _checkPibotBattery(hero) {
    if (!hero.position || hero.passive !== 'pibot_passive') return;
    const idx = this.pibotBatteries.findIndex(b =>
      b.x === hero.position.x && b.y === hero.position.y
    );
    if (idx === -1) return;
    const battery = this.pibotBatteries[idx];
    const missingMana = hero.maxMana - hero.currentMana;
    const regen = Math.floor(missingMana * 0.50);
    hero.currentMana = Math.min(hero.maxMana, hero.currentMana + regen);
    this.addLog(`${hero.name} collecte une batterie — +${regen} mana !`);
    this.pibotBatteries.splice(idx, 1);
    if (this.ui) this.ui.refresh();
  }

  _checkSylviaTree(hero) {
    if (!hero.position || hero.passive !== 'sylvia_passive') return;
    const idx = (this.sylviaTrees || []).findIndex(t => t.x === hero.position.x && t.y === hero.position.y);
    if (idx === -1) return;
    this.sylviaTrees.splice(idx, 1);
    // Soin de 8% HP max (patch 1.3, avant 25 %)
    const healFactor = hero.hemorrhageTurns > 0 ? 0.5 : 1;
    const heal = Math.floor(hero.maxHP * 0.08 * healFactor);
    hero.currentHP = Math.min(hero.maxHP, hero.currentHP + heal);
    // Bonus AA ce tour
    hero.sylviaAABonusActive = true;
    this.addLog(`${hero.name} — Arbre : +${heal} HP, bonus AA activé ce tour`);
    if (this.ui) this.ui.refresh();
  }

  // ============================================================
  // LOUPS DE NOYALA
  // ============================================================

  _findWolfOwner(wolf) {
    for (const player of this.players)
      for (const hero of player.heroes)
        if (hero && hero.instanceId === wolf.ownerInstanceId) return hero;
    return null;
  }

  _wolfMove(wolf, tx, ty) {
    this._buyUndo = [];   // une action de loup empêche d'annuler les achats précédents
    if (!wolf || wolf.pmLeft <= 0) { this.addLog('Plus de PM pour ce loup !'); return false; }
    if (this._wallFor(tx, ty, wolf)) { this.addLog('Case invalide !'); return false; }
    if (this.getHeroAt(tx, ty)) { this.addLog('Case occupée par un héros !'); return false; }
    if (this.noyalaWolves.some(w => w !== wolf && w.x === tx && w.y === ty)) {
      this.addLog('Case occupée par un autre loup !'); return false;
    }
    const result = this._dijkstraPath({ x: wolf.x, y: wolf.y }, { x: tx, y: ty });
    if (!result) { this.addLog('Chemin inaccessible !'); return false; }
    if (result.cost > wolf.pmLeft) { this.addLog(`Pas assez de PM (coût ${result.cost}, reste ${wolf.pmLeft}) !`); return false; }

    wolf.x = tx; wolf.y = ty;
    wolf.pmLeft -= result.cost;
    this.addLog(`Loup déplacé en (${tx},${ty}) — PM restants : ${wolf.pmLeft}`);

    const noyala = this._findWolfOwner(wolf);

    // Collecte zone ROAM
    const brownIdx = this.brownSpots.findIndex(s => s.x === wolf.x && s.y === wolf.y);
    if (brownIdx !== -1 && noyala) {
      this._giveGold(noyala, 250);
      this.addLog(`Loup de ${noyala.name} collecte une zone de butin — +250g !`);
      this._brownMana(noyala);
      this._respawnBrownSpot(brownIdx, { x: wolf.x, y: wolf.y });
    }

    // Adjacent à un ennemi → attaque et meurt
    this._wolfBite(wolf);

    if (this.ui) this.ui.refresh();
    return true;
  }

  // Loup adjacent (orthogonalement) à un ou plusieurs ennemis — ou sur la même case qu'un
  // ennemi : il les attaque tous (50 + 1×AD de Noyala, physiques) et meurt. Renvoie true s'il a
  // explosé. Appelé quand le loup se déplace, après l'échange de Loup et Moi (2026-12-07) et
  // quand un ennemi arrive à côté du loup ou sur sa case (_checkTrap → _checkWolvesNear).
  _wolfBite(wolf) {
    const noyala = this._findWolfOwner(wolf);
    if (!noyala || !this.noyalaWolves.includes(wolf)) return false;
    const adjacentEnemies = this._getEnemies(wolf.playerIdx).filter(e =>
      e.isAlive && e.position && Math.abs(e.position.x - wolf.x) + Math.abs(e.position.y - wolf.y) <= 1
    );
    if (!adjacentEnemies.length) return false;
    // retiré AVANT les dégâts : une mort en chaîne (fin de tour, nouveau tour) ne le refait pas mordre
    this.noyalaWolves.splice(this.noyalaWolves.indexOf(wolf), 1);
    adjacentEnemies.forEach(e => {
      if (!e.isAlive) return;
      const raw = Math.floor(wolf.baseDamage + noyala.ad * wolf.adRatio);
      const dmg = this._reduceDmg(raw, 'physical', e);
      // Passif d'Aegis : la source des dégâts est le loup, pas Noyala
      this._dmgSourcePos = { x: wolf.x, y: wolf.y };
      try { this._applyDamage(e, dmg, noyala, 'physical'); } finally { this._dmgSourcePos = null; }
      this.addLog(`Loup de ${noyala.name} attaque ${e.name} : −${dmg} HP et meurt !`);
    });
    this._checkGameOver();
    if (this.ui) this.ui.refresh();
    return true;
  }

  // Un héros vient d'arriver sur une case : les loups ennemis à côté (ou sur sa case) explosent
  _checkWolvesNear(hero) {
    if (!hero?.position || !this.noyalaWolves.length) return;
    const near = this.noyalaWolves.filter(w => w.playerIdx !== hero.playerIdx &&
      Math.abs(w.x - hero.position.x) + Math.abs(w.y - hero.position.y) <= 1);
    for (const w of near) this._wolfBite(w);
  }

  // Réécrite en expansion Dijkstra à SOURCE UNIQUE (comme getReachableCells pour un héros),
  // plutôt que l'ancienne version qui appelait _dijkstraPath (un calcul de chemin complet) une
  // fois par case du plateau (900 cases, 30×30) — jamais un problème quand cette fonction n'était
  // jamais invoquée (les loups n'étaient pas pilotés), mais devenu un vrai goulot dès qu'on les
  // pilote chaque tour : avec plusieurs loups vivants en même temps (aucun plafond sur leur
  // nombre), le coût explose et peut donner l'impression que la simulation s'arrête dès qu'une
  // partie a Noyala. Même résultat, mêmes règles de blocage que l'ancienne version (traversée à
  // travers un autre loup autorisée — seule sa case d'arrivée finale est exclue, comme avant).
  getWolfReachableCells(wolf) {
    if (!wolf || wolf.pmLeft <= 0) return [];
    const ghost = !!(this.currentHero?.items.includes('danse_des_morts'));
    const heroBlocked = new Set();
    this.players.forEach(p => p.heroes.forEach(h => {
      if (h.isAlive && h !== this.currentHero && h.position)
        heroBlocked.add(`${h.position.x},${h.position.y}`);
    }));
    const otherWolfBlocked = new Set(
      this.noyalaWolves.filter(w => w !== wolf).map(w => `${w.x},${w.y}`)
    );

    const cost = new Map([[`${wolf.x},${wolf.y}`, 0]]);
    const pq = [{ c: 0, pos: { x: wolf.x, y: wolf.y } }];
    const cells = [];
    while (pq.length) {
      pq.sort((a, b) => a.c - b.c);
      const { c, pos } = pq.shift();
      const posKey = `${pos.x},${pos.y}`;
      if (c > (cost.get(posKey) ?? Infinity)) continue;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const nx = pos.x + dx, ny = pos.y + dy;
        if (nx < 0 || nx >= MAP_SIZE || ny < 0 || ny >= MAP_SIZE) continue;
        if (!ghost && this._wallFor(nx, ny, wolf)) continue;
        const key = `${nx},${ny}`;
        if (!ghost && heroBlocked.has(key)) continue;
        const moveCost = (dx !== 0 && dy !== 0) ? 2 : 1;
        const newCost = c + moveCost;
        if (newCost <= wolf.pmLeft && newCost < (cost.get(key) ?? Infinity)) {
          cost.set(key, newCost);
          if (!this._wallFor(nx, ny, wolf) && !this.getHeroAt(nx, ny) && !otherWolfBlocked.has(key)) {
            cells.push({ x: nx, y: ny });
          }
          pq.push({ c: newCost, pos: { x: nx, y: ny } });
        }
      }
    }
    return cells;
  }

  // Zone de butin (1.7.1) : rend aussi 25 % du mana manquant au ROAM qui la collecte
  _brownMana(hero) {
    if (!hero || !hero.isAlive || hero.roleId !== 'roam') return;
    const gain = Math.floor(0.25 * Math.max(0, hero.maxMana - hero.currentMana));
    if (gain <= 0) return;
    hero.currentMana += gain;
    this.addLog(`${hero.name} — Zone de butin : +${gain} mana`);
  }

  // Bottes « libérées » par la recette : composants bottes possédés, comptés un par un (achat
  // partiel compris). Même calcul pour buyItem, canBuyItem et la boutique.
  _bootsFreed(hero, recipe) {
    const owned = [...hero.items];
    return recipe.reduce((n, cId) => {
      const idx = owned.indexOf(cId);
      if (idx !== -1) { owned.splice(idx, 1); return n + (EQUIPMENT[cId]?.isBoots ? 1 : 0); }
      return n;
    }, 0);
  }

  _checkBrownCollection(hero) {
    // Héros mort entre-temps (ex. tué par l'échange de Chronos) : rien à ramasser
    // (correctif de plantage, même garde que _checkTrap)
    if (!hero.position) return;
    const key = `${hero.position.x},${hero.position.y}`;
    const idx = this.brownSpots.findIndex(s => `${s.x},${s.y}` === key);
    if (idx === -1) return;
    this._giveGold(hero, 250);
    this.addLog(`${hero.name} collecte une zone de butin — +250g !`);
    this._brownMana(hero);
    // Passif Layia : +1 PO d'attaque toutes les 2 zones de butin
    if (hero.passive === 'layia_passive') {
      hero.layiaBrownCount = (hero.layiaBrownCount || 0) + 1;
      if (hero.layiaBrownCount % 2 === 0) {
        hero.po++;
        this.addLog(`${hero.name} — Passif : PO d'attaque → ${hero.po} ! (${hero.layiaBrownCount} zones)`);
      } else {
        this.addLog(`${hero.name} — Passif : zone ${hero.layiaBrownCount} (PO au prochain)`);
      }
    }
    // Passif Nejir (1.7.0) : +1 % Armure et +1 % RM par zone de butin (max 20 %)
    if (hero.passive === 'nejir_passive' && (hero.nejirStacks || 0) < 20) {
      hero.nejirStacks = (hero.nejirStacks || 0) + 1;
      hero.armor++;
      hero.mr++;
      this.addLog(`${hero.name} — Passif : +1% Armure et RM (${hero.nejirStacks}/20)`);
    }
    // La case réapparaît aussitôt, du même côté, à au moins 5 cases du héros
    this._respawnBrownSpot(idx, hero.position);
    if (this.ui) this.ui.refresh();
  }

  // Donne de l'or à un héros, avec partage vers l'allié le plus proche si goldSharePct > 0
  _giveGold(hero, amount) {
    hero.gold += amount;
    hero.totalGoldEarned = (hero.totalGoldEarned || 0) + amount;
    this.teamGoldEarned[hero.playerIdx] += amount;
    if (hero.goldSharePct > 0) {
      const share = Math.floor(amount * hero.goldSharePct / 100);
      if (share > 0) {
        const allies = this._getAllies(hero.playerIdx).filter(a => a !== hero && a.position);
        if (allies.length) {
          const nearest = allies.reduce((best, a) =>
            this._chebyshev(hero.position, a.position) < this._chebyshev(hero.position, best.position) ? a : best
          );
          nearest.gold += share;
          this.teamGoldEarned[hero.playerIdx] += share;
          this.addLog(`${hero.name} partage ${share}g → ${nearest.name}`);
        }
      }
    }
  }

  _chebyshev(a, b)          { return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }
  _manhattan(a, b)          { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

  _consumeEchoCharges(caster) {
    if (!caster.items?.includes('echo_du_coeur') || !(caster.echoDuCoeurCharges > 0)) return 0;
    const charges = Math.floor(caster.echoDuCoeurCharges);
    caster.echoDuCoeurCharges = 0;
    return charges;
  }
  _getEnemies(playerIdx)    { return this.players[1 - playerIdx].heroes.filter(h => h.isAlive); }
  _getAllies(playerIdx)      { return this.players[playerIdx].heroes.filter(h => h.isAlive); }

  getHeroAt(x, y) {
    for (const p of this.players)
      for (const h of p.heroes)
        if (h.isAlive && h.position && h.position.x === x && h.position.y === y)
          return h;
    return null;
  }

  // Glyphe Ultime ennemie (patch 1.3) dans laquelle le héros se trouve : il y est enfermé
  // (ses déplacements restent dans la glyphe) et y subit des dégâts au début de son tour.
  _trappingUltimateGlyph(hero) {
    if (!hero?.position) return null;
    return this.glyphs.find(g =>
      g.type === 'ultimate' && g.playerIdx !== hero.playerIdx &&
      g.cells.some(c => c.x === hero.position.x && c.y === hero.position.y)
    ) || null;
  }

  // Héros courant enfermé dans une Glyphe Ultime : toutes les cases hors de la glyphe deviennent
  // infranchissables (_block = 2) pour la recherche de chemin. À appeler après _markHeroBlocks().
  // Remplit _trapCorner avec les pièges ennemis de hero (null : aucune restriction de diagonale)
  _markTrapCorners(hero) {
    if (_trapCornerOn) _trapCorner.fill(0);
    _trapCornerOn = false;
    if (!hero) return;
    for (const t of this.traps) {
      if (t.playerIdx === hero.playerIdx || t.x < 0 || t.x >= MAP_SIZE || t.y < 0 || t.y >= MAP_SIZE) continue;
      _trapCorner[t.y * MAP_SIZE + t.x] = 1;
      _trapCornerOn = true;
    }
  }

  _markUltimateGlyphCage() {
    const g = this._trappingUltimateGlyph(this.currentHero);
    if (!g) return;
    const inside = new Uint8Array(_N2);
    for (const c of g.cells) if (c.x >= 0 && c.x < MAP_SIZE && c.y >= 0 && c.y < MAP_SIZE) inside[c.y * MAP_SIZE + c.x] = 1;
    for (let i = 0; i < _N2; i++) if (!inside[i]) _block[i] = 2;
  }

  // Après _dijkstraPath (tableaux _dist/_done encore remplis) : reconstitue le chemin suivi, sous
  // forme de pas { i, cost } (case d'arrivée du pas, PM dépensés). Entre deux chemins de même coût,
  // préfère les cases hors de `avoid` (le héros évite les glyphes de douleur quand il le peut).
  _lastPathSteps(fromIdx, toIdx, avoid) {
    const N = MAP_SIZE, steps = [];
    const ghost = !!(this.currentHero?.items.includes('danse_des_morts'));
    let cur = toIdx;
    for (let guard = 0; cur !== fromIdx && guard < _N2; guard++) {
      const x = cur % N, y = (cur - x) / N;
      let best = -1, bestCost = 0;
      for (let k = 0; k < 8; k++) {
        const nb = _NB[k];
        const px = x - nb[0], py = y - nb[1];
        if (px < 0 || px >= N || py < 0 || py >= N) continue;
        const p = py * N + px;
        if (!_done[p] || _dist[p] !== _dist[cur] - nb[2]) continue;
        if (_cornerCut(px, py, nb[0], nb[1], ghost)) continue;
        if (best < 0 || (avoid && avoid[best] && !avoid[p])) { best = p; bestCost = nb[2]; }
      }
      if (best < 0) break;
      steps.push({ i: cur, cost: bestCost });
      cur = best;
    }
    return steps.reverse();
  }

  _diamondCells(cx, cy, size) {
    const cells = [];
    for (let dx = -size; dx <= size; dx++)
      for (let dy = -(size - Math.abs(dx)); dy <= (size - Math.abs(dx)); dy++)
        cells.push({ x: cx + dx, y: cy + dy });
    return cells;
  }

  // pathSteps : pas du déplacement à PM qui vient d'avoir lieu ({ i, cost }, voir _lastPathSteps),
  // ou null pour un déplacement forcé / un dash (compté comme 1 PM si le héros finit dans la glyphe).
  _checkGlyph(hero, pathSteps = null) {
    if (!hero?.position) return;
    for (let i = this.glyphs.length - 1; i >= 0; i--) {
      // Une glyphe précédente dans cette même boucle a pu tuer hero (dégâts de la glyphe de
      // douleur, voir plus bas) — sans ce garde-fou, la case suivante lit hero.position.x sur un
      // héros déjà mort (position devenue null), comme le crash déjà rencontré côté loups de
      // Noyala (état figé réutilisé après une mort en plein tour).
      if (!hero.position) break;
      const g = this.glyphs[i];
      // Glyphe de Douleur (patch 1.3) : dégâts pour CHAQUE PM dépensé pour un pas qui arrive dans
      // la glyphe (cumulable ; un pas qui en sort ne compte pas). La glyphe reste en place.
      if (g.type === 'pain' && hero.playerIdx !== g.playerIdx) {
        const inG = idx => g.cells.some(c => c.y * MAP_SIZE + c.x === idx);
        const pm = pathSteps
          ? pathSteps.reduce((n, s) => n + (inG(s.i) ? s.cost : 0), 0)
          : (inG(hero.position.y * MAP_SIZE + hero.position.x) ? 1 : 0);
        if (pm > 0) {
          const raw = Math.floor(g.baseDamage + g.ownerHero.ap * g.apRatio);
          const dmg = this._reduceDmg(raw, g.damageType, hero) * pm;
          const _glyphSpell = { damageType: g.damageType };
          this._applySpellDamage(g.ownerHero, _glyphSpell, hero, dmg);
          this.addLog(`${hero.name} déclenche la Glyphe de Douleur de ${g.ownerHero.name} — ${dmg} dégâts magiques !`);
          this._checkGameOver();
          if (this.ui) this.ui.refresh();
        }
        continue;
      }
      if (!hero.position || !g.cells.some(c => c.x === hero.position.x && c.y === hero.position.y)) continue;
      // Shallah passive: +1 PM quand il marche dans sa propre glyphe pendant son tour — une seule
      // fois par glyphe et par tour (1.6.3 : avant, chaque pas dans la glyphe redonnait 1 PM)
      if (hero === g.ownerHero && hero.passive === 'shallah_passive' && this.currentHero === hero
          && g.shallahPmTurn !== this.globalTurn) {
        g.shallahPmTurn = this.globalTurn;
        this.movementLeft++;
        this.addLog(`${hero.name} — Passif : +1 PM (glyphe)`);
      }
    }
  }

  _applySpellEffects(spell, targets) {
    if (!spell.effects?.length) return;
    spell.effects.forEach(eff => {
      targets.forEach(t => {
        if (!t.isAlive) return;
        if ((t.invincibleTurnsLeft || 0) > 0) return;
        // Vaillance (Ondine) : annule le premier débuff du tour
        if (t.passive === 'vaillance' && !t.debuffDodgedThisTurn) {
          t.debuffDodgedThisTurn = true;
          this.addLog(`${t.name} — Vaillance : débuff annulé !`);
          return;
        }
        let debuffApplied = false;
        if (eff.type === 'stun') {
          // Passif Protection Divine : un allié à moins de 10 cases peut annuler le stun
          const protector = this._getAllies(t.playerIdx).find(a =>
            a.isAlive && a.position && t.position &&
            a.items.includes('protection_divine') &&
            !(a.protectionDivineCooldown > 0) &&
            this._manhattan(a.position, t.position) < 10
          );
          if (protector) {
            protector.protectionDivineCooldown = 7;
            this.addLog(`${protector.name} — Protection Divine : stun sur ${t.name} annulé ! (CD 7 tours)`);
            const _pdHeal = this._itemHeal(t, 250);   // 1.7.0
            if (_pdHeal > 0) this.addLog(`${t.name} — Protection Divine : +${_pdHeal} HP`);
          } else if (!(t.statusEffects || []).some(e => e.type === 'stun')) {
            (t.statusEffects = t.statusEffects || []).push({ ...eff });
            this.addLog(`${t.name} est étourdi !`);
            if (this.currentHero) { if (!t.debuffContributors) t.debuffContributors = {}; t.debuffContributors[this.currentHero.id] = this.globalTurn; }
            debuffApplied = true;
          }
        } else if (eff.type === 'slow') {
          const _slowEff = { ...eff };
          // Rune 15 — Triangle Glacial : +1 tour sur les ralentissements du caster
          if (this.currentHero?.runeId === 'triangle_glacial') _slowEff.turns = (_slowEff.turns || 1) + 1;
          (t.statusEffects = t.statusEffects || []).push(_slowEff);
          this.addLog(`${t.name} perd ${_slowEff.pmReduction} PM au prochain tour${this.currentHero?.runeId === 'triangle_glacial' ? ' (Triangle Glacial)' : ''}`);
          if (this.currentHero) { if (!t.debuffContributors) t.debuffContributors = {}; t.debuffContributors[this.currentHero.id] = this.globalTurn; }
          debuffApplied = true;
          // Rune 13 — Retour de Bâton : activation sur slow
          if (this.currentHero?.runeId === 'retour_de_baton' && !(this.currentHero.runeCd > 0)) {
            this.currentHero.armor += 20; this.currentHero.mr += 20;
            this.currentHero._r13Active = true; this.currentHero._r13TurnsLeft = 2;
            this.currentHero.runeCd = 5;
            this.addLog(`${this.currentHero.name} — Retour de Bâton : +20% Armure +20% RM (2 tours)`);
          }
        } else if (eff.type === 'hemorrhage') {
          (t.statusEffects = t.statusEffects || []).push({ ...eff });
          this.addLog(`${t.name} subit une hémorragie (soins -50% pendant ${eff.turns} tour${eff.turns > 1 ? 's' : ''})`);
          if (this.currentHero) { if (!t.debuffContributors) t.debuffContributors = {}; t.debuffContributors[this.currentHero.id] = this.globalTurn; }
          debuffApplied = true;
        } else if (eff.type === 'malediction') {
          (t.statusEffects = t.statusEffects || []).push({ ...eff });
          this.addLog(`${t.name} est maudit (portée sorts -3 pendant ${eff.turns} tour${eff.turns > 1 ? 's' : ''})`);
          if (this.currentHero) { if (!t.debuffContributors) t.debuffContributors = {}; t.debuffContributors[this.currentHero.id] = this.globalTurn; }
          debuffApplied = true;
        } else if (eff.type === 'mute') {
          if (!(t.statusEffects || []).some(e => e.type === 'mute')) {
            (t.statusEffects = t.statusEffects || []).push({ ...eff });
            this.addLog(`${t.name} est muet — sorts bloqués pendant ${eff.turns} tour${eff.turns > 1 ? 's' : ''} !`);
            if (this.currentHero) { if (!t.debuffContributors) t.debuffContributors = {}; t.debuffContributors[this.currentHero.id] = this.globalTurn; }
            debuffApplied = true;
          }
        } else if (eff.type === 'root') {
          t.rootTurns = Math.max(t.rootTurns || 0, eff.turns);
          this.addLog(`${t.name} est immobilisé (PM et dash bloqués) pendant ${eff.turns} tour${eff.turns > 1 ? 's' : ''} !`);
          if (this.currentHero) { if (!t.debuffContributors) t.debuffContributors = {}; t.debuffContributors[this.currentHero.id] = this.globalTurn; }
          debuffApplied = true;
          // Rune 13 — Retour de Bâton : activation sur root
          if (this.currentHero?.runeId === 'retour_de_baton' && !(this.currentHero.runeCd > 0)) {
            this.currentHero.armor += 20; this.currentHero.mr += 20;
            this.currentHero._r13Active = true; this.currentHero._r13TurnsLeft = 2;
            this.currentHero.runeCd = 5;
            this.addLog(`${this.currentHero.name} — Retour de Bâton : +20% Armure +20% RM (2 tours)`);
          }
        } else if (eff.type === 'mr_shred') {
          (t.statusEffects = t.statusEffects || []).push({ ...eff });
          this.addLog(`${t.name} perd 20% de RM pendant ${eff.turns} tours`);
          if (this.currentHero) { if (!t.debuffContributors) t.debuffContributors = {}; t.debuffContributors[this.currentHero.id] = this.globalTurn; }
          debuffApplied = true;
        }
      });
    });

  }

  // Cases libres autour de pos (pour faire atterrir `who`, par défaut le héros exclu = le lanceur) :
  // ni mur, ni Mur Astral adverse de `who`, ni héros (sauf exclude)
  _getAdjacentFreeCells(pos, exclude, who = exclude) {
    const cells = [];
    const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
    for (const {dx, dy} of dirs) {
      const nx = pos.x + dx, ny = pos.y + dy;
      if (this._wallFor(nx, ny, who)) continue;
      const occupant = this.getHeroAt(nx, ny);
      if (occupant && occupant !== exclude) continue;
      cells.push({ x: nx, y: ny });
    }
    return cells;
  }

  addLog(msg) {
    if (!this.logEnabled) return;
    this.log.push(msg);
    this.logIndex++;
    if (this.log.length > 200) this.log.shift();
    if (this.ui) this.ui.appendLog(msg);
  }

  // ============================================================
  // GAME OVER
  // ============================================================

  _checkGameOver() {
    const a0 = this.players[0].heroes.filter(h => h.isAlive).length;
    const a1 = this.players[1].heroes.filter(h => h.isAlive).length;
    if (a0 === 0 && a1 === 0) { this.endGame(null); return; }
    if (a0 === 0)              { this.endGame(1);    return; }
    if (a1 === 0)              { this.endGame(0);    return; }
    if (this.currentHero && !this.currentHero.isAlive) this.endHeroTurn();
  }

  endGame(winnerIdx) {
    if (this.phase === 'gameover') return;
    this._stopTimer();
    if (this._guestTimerHandle) { clearInterval(this._guestTimerHandle); this._guestTimerHandle = null; }
    this.phase  = 'gameover';
    this.winnerIdx = winnerIdx;

    // Record KDA to Stats before recordGameEnd
    this.players.flatMap(p => p.heroes).filter(Boolean).forEach(h => {
      this.stats.recordKDA(h.id, h.kills || 0, h.deaths || 0, h.assists || 0);
    });

    // Build match result for history + scoreboard
    const matchResult = {
      date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      turns: this.globalTurn,
      winner: winnerIdx,
      players: this.players.map((p, pi) => ({
        label: `Joueur ${pi + 1}`,
        won: winnerIdx !== null && winnerIdx === pi,
        heroes: p.heroes.filter(Boolean).map(h => ({
          name:        h.name,
          portrait:    h.portrait || null,
          colorFill:   h.colorFill,
          kills:       h.kills   || 0,
          deaths:      h.deaths  || 0,
          assists:     h.assists || 0,
          totalGold:   h.totalGoldEarned || h.gold,
          damageDealt: this.stats.getCurDamage(h.id),
          healingDone: this.stats.getCurHeals(h.id),
          items:       [...h.items],
          runeId:      h.runeId || null,
        }))
      }))
    };
    if (this.ui) this.ui.saveMatch(matchResult);

    this.stats.recordGameEnd(winnerIdx, this.players, this.globalTurn);
    if (this.ui) this.ui.showGameOver(winnerIdx, matchResult);
  }

  // ============================================================
  // ONLINE — SÉRIALISATION / DÉSÉRIALISATION
  // ============================================================

  serialize() {
    const heroToId = h => h?.instanceId ?? null;
    const serHero  = hero => ({
      ...hero,
      dots: (hero.dots || []).map(d => ({
        dmgPerTurn: d.dmgPerTurn, turns: d.turns,
        casterId: heroToId(d.caster), type: d.type, label: d.label
      })),
    });
    const serObj = obj => {
      const o = { ...obj };
      if ('ownerHero' in o) { o.ownerHeroId = heroToId(o.ownerHero); delete o.ownerHero; }
      return o;
    };
    return JSON.stringify({
      phase:              this.phase,
      players:            this.players.map(p => ({ ...p, heroes: p.heroes.map(serHero) })),
      draft:              { ...this.draft, banned: [...this.draft.banned] },
      brownSpots:         this.brownSpots,
      pibotBatteries:     this.pibotBatteries,
      noyalaWolves:       this.noyalaWolves,
      sylviaTrees:        this.sylviaTrees,
      penelopePlants:     this.penelopePlants,
      traps:              this.traps.map(serObj),
      glyphs:             this.glyphs.map(serObj),
      bombZones:          this.bombZones.map(serObj),
      hateWalls:          this.hateWalls.map(serObj),
      lameEauZones:       this.lameEauZones.map(serObj),
      amourFouZones:      this.amourFouZones.map(serObj),
      teamGoldEarned:     this.teamGoldEarned,
      globalTurn:         this.globalTurn,
      heroTurnIndex:      this.heroTurnIndex,
      log:                this.log,
      logIndex:           this.logIndex,
      winner:             this.winnerIdx,
      currentHeroId:      heroToId(this.currentHero),
      actionMode:         this.actionMode,
      selectedSpellId:    this.selectedSpell?.id ?? null,
      actionsUsed:        this.actionsUsed,
      movementLeft:       this.movementLeft,
      autoAttacksUsed:    this.autoAttacksUsed,
      autoAttacksAllowed: this.autoAttacksAllowed,
      spellsUsed:         this.spellsUsed,
      canBuy:             this.canBuy,
      canUndoBuy:         this.canUndoBuy(),
      timeLeft:           this.timeLeft,
      timerPaused:        this.timerPaused,
    }, _setAwareReplacer);
  }

  applySerializedState(stateStr) {
    const s = typeof stateStr === 'string' ? JSON.parse(stateStr, _setAwareReviver) : stateStr;

    // Journal venu d'un hôte dans une autre langue (ex. coréen) : remplacer ses noms de héros et de
    // sorts par ceux de la langue locale. Un hôte en français n'a pas besoin de ça : le traducteur
    // de l'invité reconnaît déjà les noms français (et remplacer des noms latins courts dans du
    // texte français risquerait de toucher d'autres mots).
    const _renames = [];
    const _latin = /^[\u0000-ɏ’]+$/;
    (s.players || []).forEach(p => (p.heroes || []).forEach(h => {
      const t = HERO_TYPES[h.id];
      if (!t) return;
      if (h.name && h.name !== t.name && !_latin.test(h.name)) _renames.push([h.name, t.name]);
      (h.spells || []).forEach(sp => {
        const ts = (t.spells || []).find(x => x.id === sp.id);
        if (ts && sp.name && sp.name !== ts.name && !_latin.test(sp.name)) _renames.push([sp.name, ts.name]);
      });
    }));
    if (_renames.length && Array.isArray(s.log)) {
      _renames.sort((a, b) => b[0].length - a[0].length);
      s.log = s.log.map(m => typeof m === 'string' ? _renames.reduce((acc, [a, b]) => acc.split(a).join(b), m) : m);
    }

    this.phase              = s.phase;
    this.players            = s.players;
    this.draft              = { ...s.draft, banned: new Set(s.draft.banned) };
    this.brownSpots         = s.brownSpots;
    this.pibotBatteries     = s.pibotBatteries || [];
    this.noyalaWolves       = s.noyalaWolves   || [];
    this.sylviaTrees        = s.sylviaTrees    || [];
    this.penelopePlants     = s.penelopePlants || [];
    this.teamGoldEarned     = s.teamGoldEarned;
    this.globalTurn         = s.globalTurn;
    this.heroTurnIndex      = s.heroTurnIndex;
    const _prevLogIndex = this.logIndex || 0;
    this.log                = s.log;
    this.logIndex           = s.logIndex || 0;
    // Afficher les nouvelles entrées de log côté receveur (mode en ligne)
    const _newCount = this.logIndex - _prevLogIndex;
    if (this.ui && _newCount > 0) {
      s.log.slice(-_newCount).forEach(msg => this.ui.appendLog(msg));
    }
    this.winnerIdx          = s.winner;
    this.actionMode         = s.actionMode;
    this.actionsUsed        = s.actionsUsed;
    this.movementLeft       = s.movementLeft;
    this.autoAttacksUsed    = s.autoAttacksUsed;
    this.autoAttacksAllowed = s.autoAttacksAllowed;
    this.spellsUsed         = s.spellsUsed;
    this.canBuy             = s.canBuy;
    this._remoteCanUndoBuy  = !!s.canUndoBuy;
    this.timeLeft           = s.timeLeft;
    this.timerPaused        = s.timerPaused || false;

    // Timer côté invité : relancer un compte à rebours local depuis la valeur reçue
    if (this._guestTimerHandle) { clearInterval(this._guestTimerHandle); this._guestTimerHandle = null; }
    if (this.phase === 'playing' && this.ui) {
      this.ui.updateTimer(this.timeLeft, this.timerPaused);
      if (!this.timerPaused) {
        this._guestTimerHandle = setInterval(() => {
          this.timeLeft = Math.max(0, this.timeLeft - 1);
          this.ui.updateTimer(this.timeLeft, false);
          if (this.timeLeft <= 0) { clearInterval(this._guestTimerHandle); this._guestTimerHandle = null; }
        }, 1000);
      }
    }

    const all  = [...this.players[0].heroes, ...this.players[1].heroes];
    const byId = id => all.find(h => h.instanceId === id) ?? null;

    // En ligne : l'hôte envoie les héros avec les textes de SA langue (nom, sorts). On reprend
    // ceux des données locales (déjà traduites dans la langue de ce joueur), par identifiant.
    all.forEach(h => {
      const t = HERO_TYPES[h.id];
      if (!t) return;
      h.name = t.name;
      (h.spells || []).forEach(sp => {
        const ts = (t.spells || []).find(x => x.id === sp.id);
        if (!ts) return;
        sp.name = ts.name;
        if (ts.description) sp.description = ts.description;
      });
    });

    this.currentHero   = byId(s.currentHeroId);
    this.selectedSpell = this.currentHero?.spells.find(sp => sp.id === s.selectedSpellId) ?? null;

    // Les Set par héros (Cupidon/Titan's Heart/Fenino...) sont déjà de vrais Set à ce stade — voir
    // _setAwareReviver, appliqué par JSON.parse ci-dessus avant même d'arriver ici.
    all.forEach(h => {
      if (h.dots) h.dots = h.dots.map(d => ({ ...d, caster: byId(d.casterId) }));
    });

    const relink = arr => (arr || []).map(o => ({ ...o, ownerHero: byId(o.ownerHeroId) }));
    this.traps        = relink(s.traps);
    this.glyphs       = relink(s.glyphs);
    this.bombZones    = relink(s.bombZones);
    this.hateWalls    = relink(s.hateWalls);
    this.lameEauZones     = relink(s.lameEauZones);
    this.amourFouZones    = relink(s.amourFouZones || []);
  }
}
