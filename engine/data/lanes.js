// ============================================================
// LANES, CREEPS ET TOURS (patch 1.4)
// Toutes les valeurs d'équilibrage des creeps et des tours sont ici.
// Les valeurs marquées « provisoire » attendent les chiffres définitifs de l'utilisateur.
// ============================================================

// Une vague apparaît aux tours globaux 1, 5, 9, 13... (tous les 4 tours)
export const CREEP_WAVE_INTERVAL = 4;
// Cases parcourues par un creep à chaque fin de tour global
export const CREEP_MOVE = 3;
// HP et dégâts : +100 % des valeurs de la vague 1 par vague, plafond +800 % (×9, vague 9)
export const CREEP_MAX_MULT = 9;
export function creepWaveMult(wave) { return Math.min(CREEP_MAX_MULT, Math.max(1, wave)); }

// Roam : la moitié de l'or des creeps jusqu'au tour global 10 inclus
export const ROAM_CREEP_GOLD_PCT = 0.5;
export const ROAM_CREEP_GOLD_UNTIL_TURN = 10;

export const CREEP_TYPES = {
  melee: { name: 'Creep Corps à Corps', short: 'Cac',   hp: 50,  dmg: 20, dmgType: 'physical', range: 1, armor: 0, mr: 0, gold: 100 }, // dmg, gold : provisoire
  mage:  { name: 'Creep Mage',          short: 'Mage',  hp: 30,  dmg: 25, dmgType: 'magical',  range: 3, armor: 0, mr: 0, gold: 80 },  // dmg, gold, portée : provisoire
  canon: { name: 'Creep Canon',         short: 'Canon', hp: 100, dmg: 40, dmgType: 'physical', range: 4, armor: 0, mr: 0, gold: 200 }, // dmg, gold, portée : provisoire
};
// Ordre de la file, de la tête à la queue
export const WAVE_ORDER = ['melee', 'melee', 'melee', 'mage', 'mage', 'canon'];

export const TOWER = {
  name: 'Tour',
  hp: 1500,
  armor: 0, mr: 0,           // provisoire
  baseDmg: 100,              // dégâts physiques au tour global 1
  dmgPerTurn: 10,            // +10 par tour global
};
export function towerDamage(globalTurn) { return TOWER.baseDmg + TOWER.dmgPerTurn * Math.max(0, globalTurn - 1); }

// Zone de soin (6×6 autour de la tour) : % des HP manquants en fin de tour du héros, sans recharge
export const HEAL_ZONE_PCT = 0.08;

// Coin haut-gauche de chaque tour 2×2 ; la zone de soin 6×6 est centrée dessus
export const TOWER_ORIGINS = [{ x: 5, y: 14 }, { x: 23, y: 14 }];

function towerCells(o) { return [{ x: o.x, y: o.y }, { x: o.x + 1, y: o.y }, { x: o.x, y: o.y + 1 }, { x: o.x + 1, y: o.y + 1 }]; }
function healZoneCells(o) {
  const cells = [];
  for (let dx = -2; dx <= 3; dx++) for (let dy = -2; dy <= 3; dy++) {
    const x = o.x + dx, y = o.y + dy;
    if (x >= o.x && x <= o.x + 1 && y >= o.y && y <= o.y + 1) continue; // la tour elle-même
    cells.push({ x, y });
  }
  return cells;
}
export const TOWER_CELLS = TOWER_ORIGINS.map(towerCells);
export const HEAL_ZONE_CELLS = TOWER_ORIGINS.map(healZoneCells);

// ── Routes des creeps ──
// Chaque route va de la case d'apparition jusqu'à la case adjacente à la tour adverse.
// Les deux camps sont symétriques par rotation de 180° autour du centre : (x, y) → (29−x, 29−y).
// Les files adverses d'une même lane avancent sur deux lignes voisines : elles ne se croisent pas
// mais se retrouvent côte à côte et se battent.
function seg(a, b) {
  const out = [];
  const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  let x = a.x, y = a.y;
  out.push({ x, y });
  while (x !== b.x || y !== b.y) { x += dx; y += dy; out.push({ x, y }); }
  return out;
}
function route(...pts) {
  const r = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const s = seg(pts[i], pts[i + 1]);
    r.push(...(i ? s.slice(1) : s));
  }
  return r;
}
const rot = r => r.map(({ x, y }) => ({ x: 29 - x, y: 29 - y }));
const P0_ROUTES = {
  top: route({ x: 7, y: 4 },  { x: 23, y: 4 },  { x: 23, y: 13 }),
  mid: route({ x: 7, y: 14 }, { x: 22, y: 14 }),
  bot: route({ x: 7, y: 24 }, { x: 23, y: 24 }, { x: 23, y: 16 }),
};
export const LANE_IDS = ['top', 'mid', 'bot'];
export const CREEP_ROUTES = [
  P0_ROUTES,
  { top: rot(P0_ROUTES.bot), mid: rot(P0_ROUTES.mid), bot: rot(P0_ROUTES.top) },
];

// ── Murs de la carte 1.4 ──
// Quart haut-gauche, recopié par symétrie gauche/droite (x → 29−x) et haut/bas (y → 29−y).
// Les murs restent à 2 cases au moins des routes des creeps.
export const QUARTER_WALLS = [
  // couverture au-dessus de la lane haute
  [11, 2], [12, 2],
  // entre le couloir des roams (x = 1-2) et la descente de la lane (x = 6)
  [4, 7], [4, 8], [4, 9],
  // jungle entre la lane haute et la lane du milieu
  [8, 7], [9, 7], [10, 7], [8, 8],
  [13, 7], [14, 7],
  [12, 9], [13, 9], [12, 10],
  [9, 12], [10, 12], [11, 12],
];
