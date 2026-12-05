// ============================================================
// CLASSEMENT : profils à clé, historique et statistiques partagés, parties classées (ELO)
// - Pas de compte : le serveur génère une clé secrète (AA-XXXX-XXXX-XXXX-XXXX) liée à un pseudo
//   et un pays. Seul son hash SHA-256 est stocké.
// - Parties locales : envoyées par le client (profil requis) → historique + statistiques, jamais l'ELO.
// - Parties en ligne : chaque joueur envoie son rapport de fin ; l'hôte joint le détail.
//   Classée : ELO appliqué seulement si les deux rapports donnent le même vainqueur (« contestée »
//   sinon). Quitter une classée (30 s sans reconnexion) = défaite.
// ============================================================
const crypto  = require('crypto');
const express = require('express');

const START_ELO = 1000;
const K_FACTOR  = 32;
const REPORT_WAIT_MS = 20000;   // délai d'attente du 2e rapport après le 1er

// ── Données du jeu (validation des identifiants envoyés par les clients) ──
let HEROES = null, ITEMS = null, RUNES = null;
async function loadGameData() {
  const [h, e, r] = await Promise.all([
    import('../engine/data/heroes.js'), import('../engine/data/equipment.js'), import('../engine/data/runes.js')]);
  HEROES = new Set(Object.keys(h.HERO_TYPES));
  ITEMS  = new Set(Object.keys(e.EQUIPMENT));
  RUNES  = new Set(Object.keys(r.RUNES));
}

// ── Clés ──
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';     // sans 0/O/1/I
function generateKey() {
  const bytes = crypto.randomBytes(16);
  const chars = [...bytes].map(b => KEY_ALPHABET[b % 32]).join('');
  return 'AA-' + chars.match(/.{4}/g).join('-');
}
function normalizeKey(k) {
  const s = String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = s.startsWith('AA') ? s.slice(2) : s;
  return body.length === 16 ? 'AA-' + body.match(/.{4}/g).join('-') : null;
}
const hashKey = k => crypto.createHash('sha256').update('ancients-arena:' + k).digest('hex');

// ── Validation ──
const PSEUDO_RE = /^[\p{L}\p{N}_\-. ]{3,16}$/u;
function cleanPseudo(p) {
  const s = String(p || '').replace(/\s+/g, ' ').trim();
  return PSEUDO_RE.test(s) ? s : null;
}
const cleanCountry = c => (/^[A-Z]{2}$/.test(String(c || '').toUpperCase()) ? String(c).toUpperCase() : null);
const int = (v, max = 1e7) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };
const heroId = id => (typeof id === 'string' && HEROES.has(id) ? id : null);
const itemIds = (a, max) => (Array.isArray(a) ? a.filter(id => typeof id === 'string' && ITEMS.has(id)).slice(0, max) : []);
const cleanWinner = w => (w === 0 || w === 1 ? w : null);

// Tableau des scores compact : [[héros J1], [héros J2]]
function cleanResult(res) {
  if (!res || !Array.isArray(res.players) || res.players.length !== 2) return null;
  const players = res.players.map(list => (Array.isArray(list) ? list : []).slice(0, 5).map(h => {
    const id = heroId(h?.id);
    if (!id) return null;
    return { id, k: int(h.k, 99), d: int(h.d, 99), a: int(h.a, 99), gold: int(h.gold), dmg: int(h.dmg), heal: int(h.heal),
             items: itemIds(h.items, 8), rune: typeof h.rune === 'string' && RUNES.has(h.rune) ? h.rune : null };
  }).filter(Boolean));
  return players[0].length || players[1].length ? { players } : null;
}

// Détail des statistiques d'une partie (même contenu que l'accumulateur `Stats` du client)
function cleanStats(st) {
  if (!st || typeof st !== 'object') return null;
  const out = { bans: [], heroes: {}, runes: [] };
  out.bans = (Array.isArray(st.bans) ? st.bans : []).map(heroId).filter(Boolean).slice(0, 10);
  for (const [id, h] of Object.entries(st.heroes || {}).slice(0, 10)) {
    if (!heroId(id) || (h?.p !== 0 && h?.p !== 1)) continue;
    out.heroes[id] = { p: h.p, phys: int(h.phys), mag: int(h.mag), heal: int(h.heal), shield: int(h.shield),
                       k: int(h.k, 99), d: int(h.d, 99), a: int(h.a, 99), items: itemIds(h.items, 30) };
  }
  out.runes = (Array.isArray(st.runes) ? st.runes : []).slice(0, 10)
    .filter(r => typeof r?.id === 'string' && RUNES.has(r.id) && (r.p === 0 || r.p === 1)).map(r => ({ id: r.id, p: r.p }));
  return Object.keys(out.heroes).length ? out : null;
}

// ── ELO ──
function eloUpdate(ra, rb, scoreA) {
  const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
  const da = Math.round(K_FACTOR * (scoreA - ea));
  return [ra + da, rb - da];
}

// ── Agrégation des statistiques (mêmes règles que Stats.recordGameEnd côté client) ──
function aggregate(rows) {
  const data = { heroes: {}, items: {}, runes: {} };
  const H = id => (data.heroes[id] ||= { games: 0, wins: 0, bans: 0, picks: 0, dmgPhys: 0, dmgMag: 0, heals: 0, shields: 0, kills: 0, deaths: 0, assists: 0 });
  for (const { winner, stats } of rows) {
    if (!stats) continue;
    (stats.bans || []).forEach(id => { H(id).bans++; });
    for (const [id, h] of Object.entries(stats.heroes || {})) {
      const e = H(id), won = h.p === winner;
      e.games++; e.picks++; if (won) e.wins++;
      e.dmgPhys += h.phys || 0; e.dmgMag += h.mag || 0; e.heals += h.heal || 0; e.shields += h.shield || 0;
      e.kills += h.k || 0; e.deaths += h.d || 0; e.assists += h.a || 0;
      (h.items || []).forEach(it => { const x = (data.items[it] ||= { picks: 0, wins: 0 }); x.picks++; if (won) x.wins++; });
    }
    (stats.runes || []).forEach(r => { const x = (data.runes[r.id] ||= { picks: 0, wins: 0 }); x.picks++; if (r.p === winner) x.wins++; });
  }
  return { data, totalGames: rows.length };
}

// ── Objets recommandés par héros ──
// Sur les RECO_MATCHES dernières parties (inventaire final de chaque héros), chaque partie pèse
// 0,5^(rang / RECO_HALF_LIFE) : la plus récente 1, la 100e 0,5, la 200e 0,25 (les patchs changent les builds).
// Taux de pick = poids des parties où l'objet est en fin de partie / poids des parties du héros.
// Taux de victoire lissé vers 50 % (a priori de RECO_PRIOR parties) pour ne pas survaloriser un objet vu une fois.
// Score = pick × (victoire lissée / 50 %) : un objet très joué ET gagnant passe devant.
const RECO_MATCHES = 200, RECO_HALF_LIFE = 100, RECO_PRIOR = 2, RECO_TOP = 30;
function recommend(rows) {
  const heroes = {};
  rows.forEach(({ winner, result }, rank) => {
    const w = 0.5 ** (rank / RECO_HALF_LIFE);
    (result?.players || []).forEach((list, side) => {
      const win = winner === null ? 0.5 : winner === side ? 1 : 0;
      (list || []).forEach(h => {
        const e = (heroes[h.id] ||= { games: 0, weight: 0, items: {} });
        e.games++; e.weight += w;
        new Set(h.items || []).forEach(id => {
          const it = (e.items[id] ||= { n: 0, p: 0, w: 0 });
          it.n++; it.p += w; it.w += w * win;
        });
      });
    });
  });
  const out = {};
  for (const [id, e] of Object.entries(heroes)) {
    const items = Object.entries(e.items).map(([itemId, it]) => {
      const pr = it.p / e.weight, wrS = (it.w + 0.5 * RECO_PRIOR) / (it.p + RECO_PRIOR);
      return { id: itemId, n: it.n, pr: Math.round(pr * 1000) / 10, wr: Math.round(it.w / it.p * 1000) / 10, score: pr * wrS / 0.5 };
    }).sort((a, b) => b.score - a.score).slice(0, RECO_TOP)
      .map(({ score, ...rest }) => ({ ...rest, score: Math.round(score * 1000) / 1000 }));
    if (items.length) out[id] = { games: e.games, items };
  }
  return out;
}

function createLeague(store) {
  let statsCache = null, recoCache = null;   // invalidés à chaque nouvelle partie
  const playerCache = new Map();  // keyHash → joueur (évite une requête par message socket)

  async function playerFromKey(key) {
    const k = normalizeKey(key);
    if (!k) return null;
    const h = hashKey(k);
    if (playerCache.has(h)) return playerCache.get(h);
    const p = await store.playerByKeyHash(h);
    if (p) playerCache.set(h, p);
    return p;
  }

  // Joint les profils (pseudo, pays) aux parties pour l'affichage
  async function withPlayers(matches) {
    const ids = matches.flatMap(m => [m.p0, m.p1, m.submittedBy]).filter(Number.isInteger);
    const players = Object.fromEntries((await store.playersByIds(ids)).map(p => [p.id, { id: p.id, pseudo: p.pseudo, country: p.country, elo: p.elo }]));
    return { matches, players };
  }

  async function recordMatch(m, ratings) {
    const id = await store.insertMatch(m, ratings);
    statsCache = null; recoCache = null;
    // les ELO ont changé : on vide le cache des profils concernés
    if (ratings?.length) for (const [h, p] of playerCache) if (ratings.some(r => r.id === p.id)) playerCache.delete(h);
    return id;
  }

  // ── Routes HTTP ──
  const router = express.Router();
  const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error('[league]', e); res.status(500).json({ error: 'Erreur serveur' }); });

  // Limite simple de créations de profil par adresse IP (10 / heure)
  const creations = new Map();
  function allowCreation(ip) {
    const now = Date.now(), list = (creations.get(ip) || []).filter(t => now - t < 3600e3);
    if (list.length >= 10) return false;
    list.push(now); creations.set(ip, list);
    return true;
  }

  router.get('/status', (req, res) => res.json({ ok: true, storage: store.kind }));

  router.post('/profile', wrap(async (req, res) => {
    const pseudo = cleanPseudo(req.body?.pseudo), country = cleanCountry(req.body?.country);
    if (!pseudo)  return res.status(400).json({ error: 'PSEUDO' });
    if (!country) return res.status(400).json({ error: 'COUNTRY' });
    if (!allowCreation(req.ip)) return res.status(429).json({ error: 'LIMIT' });
    const key = generateKey();
    try {
      const player = await store.createPlayer({ pseudo, country, keyHash: hashKey(key) });
      res.json({ key, player });
    } catch (e) {
      if (e.code === 'TAKEN') return res.status(409).json({ error: 'TAKEN' });
      throw e;
    }
  }));

  router.post('/login', wrap(async (req, res) => {
    const player = await playerFromKey(req.body?.key);
    if (!player) return res.status(404).json({ error: 'KEY' });
    res.json({ key: normalizeKey(req.body.key), player });
  }));

  // Clé perdue : l'administrateur (variable d'environnement ADMIN_TOKEN, page admin.html)
  // génère une nouvelle clé pour un pseudo ; l'ancienne ne fonctionne plus.
  const adminFails = new Map();
  router.post('/admin/reset-key', wrap(async (req, res) => {
    const token = process.env.ADMIN_TOKEN;
    const fails = adminFails.get(req.ip) || 0;
    if (!token) return res.status(503).json({ error: 'NO_ADMIN' });
    if (fails >= 10) return res.status(429).json({ error: 'LIMIT' });
    const given = Buffer.from(String(req.get('x-admin-token') || ''));
    const ok = given.length === Buffer.byteLength(token) && crypto.timingSafeEqual(given, Buffer.from(token));
    if (!ok) { adminFails.set(req.ip, fails + 1); return res.status(403).json({ error: 'TOKEN' }); }
    const player = await store.playerByPseudo(req.body?.pseudo || '');
    if (!player) return res.status(404).json({ error: 'NOT_FOUND' });
    const key = generateKey();
    await store.setKeyHash(player.id, hashKey(key));
    for (const [h, p] of playerCache) if (p.id === player.id) playerCache.delete(h);
    res.json({ key, player });
  }));

  router.get('/leaderboard', wrap(async (req, res) => {
    res.json({ players: await store.leaderboard() });
  }));

  router.get('/players/:pseudo', wrap(async (req, res) => {
    const player = await store.playerByPseudo(req.params.pseudo);
    if (!player) return res.status(404).json({ error: 'NOT_FOUND' });
    const matches = await store.listMatches({ playerId: player.id, limit: 30 });
    res.json({ player, ...(await withPlayers(matches)) });
  }));

  router.get('/matches', wrap(async (req, res) => {
    let playerId = null;
    if (req.query.player) {
      const p = await store.playerByPseudo(req.query.player);
      if (!p) return res.json({ matches: [], players: {} });
      playerId = p.id;
    }
    const matches = await store.listMatches({ playerId, limit: int(req.query.limit, 100) || 30, beforeId: int(req.query.before) || null });
    res.json(await withPlayers(matches));
  }));

  router.get('/stats', wrap(async (req, res) => {
    if (!statsCache) statsCache = aggregate(await store.statsRows());
    res.json(statsCache);
  }));

  router.get('/recommendations', wrap(async (req, res) => {
    if (!recoCache) recoCache = { matches: RECO_MATCHES, heroes: recommend(await store.recentResults(RECO_MATCHES)) };
    res.json(recoCache);
  }));

  // Partie locale (profil requis) : historique + statistiques, jamais d'ELO
  router.post('/matches', wrap(async (req, res) => {
    const player = await playerFromKey(req.get('x-player-key'));
    if (!player) return res.status(401).json({ error: 'KEY' });
    const result = cleanResult(req.body?.result);
    if (!result) return res.status(400).json({ error: 'RESULT' });
    const id = await recordMatch({ mode: 'local', winner: cleanWinner(req.body.winner), turns: int(req.body.turns, 1000),
                                   submittedBy: player.id, result, stats: cleanStats(req.body.stats) });
    res.json({ id });
  }));

  // ── Rapports de fin de partie en ligne ──
  // room : { sockets, playerIds: [id|null, id|null], ranked, started, reports: [null, null], finalized, reportTimer }
  async function finalizeRoom(room, { abandonIdx = null } = {}) {
    if (room.finalized || !room.started) return null;
    room.finalized = true;
    clearTimeout(room.reportTimer);
    const [r0, r1] = room.reports;
    let winner = null, status = 'ok';
    if (abandonIdx !== null) { winner = 1 - abandonIdx; status = 'abandon'; }
    else {
      const claims = [r0, r1].filter(Boolean).map(r => r.winner);
      if (!claims.length) return null;
      if (claims.length === 2 && claims[0] !== claims[1]) status = 'contested';
      winner = claims[0];
    }
    const detail = r0 || {};                       // l'hôte (joueur 0) joint le détail de la partie
    const [p0, p1] = room.playerIds;
    let ratings = [], elo = null;
    if (room.ranked && status !== 'contested' && p0 && p1 && p0 !== p1) {
      const cur = await store.eloOf([p0, p1]);
      const before = [cur[p0] ?? START_ELO, cur[p1] ?? START_ELO];
      const after = eloUpdate(before[0], before[1], winner === null ? 0.5 : winner === 0 ? 1 : 0);
      elo = { before, after };
      ratings = [
        { id: p0, elo: after[0], win: winner === 0, loss: winner === 1 },
        { id: p1, elo: after[1], win: winner === 1, loss: winner === 0 },
      ];
    }
    const id = await recordMatch({
      mode: room.ranked ? 'ranked' : 'online', status, winner, turns: int(detail.turns, 1000) || null,
      p0, p1, elo, result: detail.result || null, stats: status === 'ok' ? detail.stats || null : null,
    }, ratings);
    return { id, status, winner, elo };
  }

  function receiveReport(room, idx, payload, onFinal) {
    if (!room || room.finalized || !room.started || (idx !== 0 && idx !== 1) || room.reports[idx]) return;
    room.reports[idx] = {
      winner: cleanWinner(payload?.winner),
      turns: payload?.turns,
      result: idx === 0 ? cleanResult(payload?.result) : null,
      stats:  idx === 0 ? cleanStats(payload?.stats) : null,
    };
    const done = () => finalizeRoom(room).then(r => r && onFinal(r)).catch(e => console.error('[league] fin de partie', e));
    if (room.reports[0] && room.reports[1]) done();
    else room.reportTimer = setTimeout(done, REPORT_WAIT_MS);
  }

  return {
    router, playerFromKey, finalizeRoom, receiveReport,
    async init() { await loadGameData(); await store.init(); },
    publicInfo: p => (p ? { pseudo: p.pseudo, country: p.country, elo: p.elo } : null),
  };
}

module.exports = { createLeague, generateKey, normalizeKey, hashKey, eloUpdate, aggregate, recommend, cleanPseudo };
