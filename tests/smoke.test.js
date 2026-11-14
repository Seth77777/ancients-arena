// ============================================================
// Test de fumée — Phase 0
// Charge les scripts du jeu (comme les balises <script> du navigateur) dans un contexte Node
// isolé, sans rendu ni bot, puis joue des parties complètes humain-vs-humain avec des actions
// aléatoires choisies parmi celles que l'UI proposerait. Vérifie qu'aucune exception n'est levée
// et que chaque partie se termine (victoire ou match nul au tour 100).
// ============================================================

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
// Même ordre que index.html (hors rendu/entrée/online)
const SCRIPTS = ['stats.js', 'runes.js', 'heroes.js', 'equipment.js', 'game.js'];

function loadGame() {
  const store = {};
  const ctx = {
    console,
    Math, JSON, Date, Set, Map,
    window: {},
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; },
    },
    // Le timer de tour (120 s) n'a pas de sens en headless : on le neutralise
    setInterval: () => 0, clearInterval: () => {},
    setTimeout: () => 0, clearTimeout: () => {},
  };
  vm.createContext(ctx);
  for (const f of SCRIPTS) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), ctx, { filename: f });
  }
  return { ctx, get: name => vm.runInContext(name, ctx) };
}

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];

// PRNG simple et reproductible pour le test (le jeu lui-même utilise encore Math.random)
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Reproduit la forme des cibles que js/input.js passe à castSpell selon le type de sort
// (voir input.js _toggleSpell et le clic sur la carte en mode 'spell').
const INSTANT_TYPES = ['self', 'no_target', 'pm_sacrifice', 'pibot_w'];
const DIRS = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];
function castLikeUI(g, spell, rnd) {
  const hero = g.currentHero;
  if (INSTANT_TYPES.includes(spell.targetType) || (spell.targetType === 'solo_recall' && hero.soloRecallActive)) {
    return g.castSpell(spell, null);
  }
  const tg = g.getSpellTargets(spell) || {};
  const heroes = tg.heroes || [], cells = tg.cells || [];
  if (spell.targetType === 'push_enemy') {
    if (heroes.length) g.castSpell(spell, { hero: pick(heroes, rnd), ...pick(DIRS, rnd) });
    return;
  }
  if (spell.targetType === 'wind_glyph') {
    if (cells.length) { const c = pick(cells, rnd); g.castSpell(spell, { x: c.x, y: c.y, ...pick(DIRS, rnd) }); }
    return;
  }
  if (heroes.length && (!cells.length || rnd() < 0.5)) return g.castSpell(spell, { hero: pick(heroes, rnd) });
  if (cells.length) { const c = pick(cells, rnd); return g.castSpell(spell, { x: c.x, y: c.y }); }
  // Aucune cible proposée : l'UI ne permettrait pas de lancer le sort
}

function playRandomGame(seed) {
  const { get } = loadGame();
  const GameState = get('GameState');
  const HERO_TYPES = get('HERO_TYPES');
  const RUNES = get('RUNES');
  const EQUIPMENT = get('EQUIPMENT');
  const rnd = mulberry32(seed);
  const g = new GameState();

  // Draft humain-vs-humain : bans puis picks avec rune
  const runeIds = Object.keys(RUNES);
  let guard = 0;
  while (g.phase === 'draft' && guard++ < 200) {
    const avail = Object.keys(HERO_TYPES).filter(id => !g._isUnavailable(id));
    const id = pick(avail, rnd);
    if (g.draft.phase === 'ban') g.banHero(id);
    else g.pickHeroWithRune(id, pick(runeIds, rnd));
  }
  assert.strictEqual(g.phase, 'playing', 'le draft doit aboutir à une partie');

  let heroTurns = 0;
  while (g.phase === 'playing' && heroTurns < 2000) {
    const hero = g.currentHero;
    // Achat éventuel (uniquement en début de tour)
    if (rnd() < 0.5) {
      const affordable = Object.keys(EQUIPMENT).filter(id => g.getBuyCost(hero, id) <= hero.gold);
      if (affordable.length) g.buyItem(pick(affordable, rnd));
    }
    // Quelques actions aléatoires
    for (let a = 0; a < 6 && g.phase === 'playing' && g.currentHero === hero; a++) {
      const r = rnd();
      if (r < 0.35) {
        const cells = g.getReachableCells();
        if (cells.length) { const c = pick(cells, rnd); g.moveHero(c.x, c.y); }
      } else if (r < 0.55) {
        const t = g.getAttackTargets();
        if (t.length) g.autoAttack(pick(t, rnd));
      } else {
        castLikeUI(g, pick(hero.spells, rnd), rnd);
      }
    }
    if (g.phase === 'playing' && g.currentHero === hero) g.endHeroTurn();
    heroTurns++;
  }
  return g;
}

test('les scripts du jeu se chargent sans aucun code d\'IA', () => {
  const { ctx, get } = loadGame();
  assert.strictEqual(typeof get('GameState'), 'function');
  assert.strictEqual(vm.runInContext('typeof GameBot', ctx), 'undefined');
  assert.strictEqual(vm.runInContext('typeof NeuralNet', ctx), 'undefined');
});

test('parties complètes humain-vs-humain (actions aléatoires) sans erreur', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const g = playRandomGame(seed);
    assert.strictEqual(g.phase, 'gameover', `seed ${seed} : la partie doit se terminer`);
    assert.ok(g.winner === 0 || g.winner === 1 || g.winner === null);
  }
});

test('le serveur démarre, sert le jeu et n\'expose plus les routes de simulation', async () => {
  const PORT = 39170;
  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT }, stdio: 'pipe' });
  try {
    await new Promise((res, rej) => {
      srv.stdout.on('data', d => { if (String(d).includes('en ligne')) res(); });
      srv.on('exit', c => rej(new Error('serveur arrêté, code ' + c)));
      setTimeout(() => rej(new Error('timeout démarrage serveur')), 5000);
    });
    const get = url => new Promise((res, rej) =>
      http.get(`http://localhost:${PORT}${url}`, r => { r.resume(); res(r.statusCode); }).on('error', rej));
    assert.strictEqual(await get('/'), 200);
    assert.strictEqual(await get('/js/game.js'), 200);
    assert.strictEqual(await get('/simulations.html'), 404);
    assert.strictEqual(await get('/api/simulations'), 404);
    assert.strictEqual(await get('/api/nn/weights'), 404);
  } finally {
    srv.kill();
  }
});
