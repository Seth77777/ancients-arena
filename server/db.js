// ============================================================
// STOCKAGE DU CLASSEMENT (profils, parties, ELO)
// - DATABASE_URL défini (Neon sur Render) → PostgreSQL
// - sinon → fichier JSON local `.data/league.json` (développement ; sur Render sans base,
//   ce fichier serait effacé à chaque redémarrage). `.data` commence par un point :
//   express.static ne le sert jamais.
// Les deux implémentations exposent exactement la même interface (toutes les méthodes sont async).
// ============================================================
const fs   = require('fs');
const path = require('path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id            SERIAL PRIMARY KEY,
  pseudo        TEXT NOT NULL,
  pseudo_lc     TEXT NOT NULL UNIQUE,
  country       TEXT NOT NULL,
  key_hash      TEXT NOT NULL UNIQUE,
  elo           INTEGER NOT NULL DEFAULT 1000,
  ranked_games  INTEGER NOT NULL DEFAULT 0,
  ranked_wins   INTEGER NOT NULL DEFAULT 0,
  ranked_losses INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS matches (
  id           SERIAL PRIMARY KEY,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  mode         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'ok',
  winner       SMALLINT,
  turns        INTEGER,
  p0           INTEGER,
  p1           INTEGER,
  submitted_by INTEGER,
  elo          JSONB,
  result       JSONB,
  stats        JSONB
);
CREATE INDEX IF NOT EXISTS matches_p0_idx ON matches (p0);
CREATE INDEX IF NOT EXISTS matches_p1_idx ON matches (p1);
CREATE INDEX IF NOT EXISTS matches_by_idx ON matches (submitted_by);
`;

// Forme publique d'un joueur (jamais le hash de la clé)
function publicPlayer(r) {
  if (!r) return null;
  return {
    id: r.id, pseudo: r.pseudo, country: r.country, elo: r.elo,
    rankedGames: r.ranked_games, rankedWins: r.ranked_wins, rankedLosses: r.ranked_losses,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

function publicMatch(r) {
  return {
    id: r.id, date: new Date(r.created_at).toISOString(), mode: r.mode, status: r.status,
    winner: r.winner, turns: r.turns, p0: r.p0, p1: r.p1, submittedBy: r.submitted_by,
    elo: r.elo || null, result: r.result || null,
  };
}

// ── PostgreSQL ──────────────────────────────────────────────
class PgStore {
  // `Pool` injectable (tests : pg-mem)
  constructor(connectionString, Pool = require('pg').Pool) {
    const ssl = /localhost|127\.0\.0\.1/.test(connectionString || '') ? false : { rejectUnauthorized: false };
    this.pool = connectionString ? new Pool({ connectionString, ssl, max: 5 }) : new Pool();
    this.kind = 'postgres';
  }

  async init() {
    for (const stmt of SCHEMA.split(';').map(s => s.trim()).filter(Boolean)) await this.pool.query(stmt);
  }

  async createPlayer({ pseudo, country, keyHash }) {
    try {
      const { rows } = await this.pool.query(
        'INSERT INTO players (pseudo, pseudo_lc, country, key_hash) VALUES ($1, $2, $3, $4) RETURNING *',
        [pseudo, pseudo.toLowerCase(), country, keyHash]);
      return publicPlayer(rows[0]);
    } catch (e) {
      if (e.code === '23505' || /unique|duplicate/i.test(e.message)) { const err = new Error('TAKEN'); err.code = 'TAKEN'; throw err; }
      throw e;
    }
  }

  async playerByKeyHash(keyHash) {
    const { rows } = await this.pool.query('SELECT * FROM players WHERE key_hash = $1', [keyHash]);
    if (rows[0]) await this.pool.query('UPDATE players SET last_seen = now() WHERE id = $1', [rows[0].id]);
    return publicPlayer(rows[0]);
  }

  async setKeyHash(id, keyHash) {
    await this.pool.query('UPDATE players SET key_hash = $1 WHERE id = $2', [keyHash, id]);
  }

  async playerByPseudo(pseudo) {
    const { rows } = await this.pool.query('SELECT * FROM players WHERE pseudo_lc = $1', [String(pseudo).toLowerCase()]);
    return publicPlayer(rows[0]);
  }

  async playersByIds(ids) {
    const list = [...new Set(ids.filter(Number.isInteger))];
    if (!list.length) return [];
    const { rows } = await this.pool.query(`SELECT * FROM players WHERE id IN (${list.map((_, i) => '$' + (i + 1)).join(',')})`, list);
    return rows.map(publicPlayer);
  }

  async leaderboard() {
    const { rows } = await this.pool.query('SELECT * FROM players WHERE ranked_games > 0 ORDER BY elo DESC, ranked_wins DESC, id ASC LIMIT 500');
    return rows.map(publicPlayer);
  }

  // Insère une partie ; `ratings` = [{ id, elo, win, loss }] appliqués dans la même transaction
  async insertMatch(m, ratings = []) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const r of ratings) {
        await client.query(
          'UPDATE players SET elo = $1, ranked_games = ranked_games + 1, ranked_wins = ranked_wins + $2, ranked_losses = ranked_losses + $3 WHERE id = $4',
          [r.elo, r.win ? 1 : 0, r.loss ? 1 : 0, r.id]);
      }
      const { rows } = await client.query(
        `INSERT INTO matches (mode, status, winner, turns, p0, p1, submitted_by, elo, result, stats)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [m.mode, m.status || 'ok', m.winner, m.turns, m.p0 ?? null, m.p1 ?? null, m.submittedBy ?? null,
         m.elo ? JSON.stringify(m.elo) : null, m.result ? JSON.stringify(m.result) : null, m.stats ? JSON.stringify(m.stats) : null]);
      await client.query('COMMIT');
      return rows[0].id;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { client.release(); }
  }

  async eloOf(ids) {
    return Object.fromEntries((await this.playersByIds(ids)).map(p => [p.id, p.elo]));
  }

  async listMatches({ playerId = null, limit = 30, beforeId = null } = {}) {
    const params = [], where = [];
    if (playerId) { params.push(playerId); where.push(`(p0 = $${params.length} OR p1 = $${params.length} OR submitted_by = $${params.length})`); }
    if (beforeId) { params.push(beforeId); where.push(`id < $${params.length}`); }
    params.push(Math.min(100, Math.max(1, limit)));
    const { rows } = await this.pool.query(
      `SELECT id, created_at, mode, status, winner, turns, p0, p1, submitted_by, elo, result FROM matches
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT $${params.length}`, params);
    return rows.map(publicMatch);
  }

  // Tableaux des scores des dernières parties fiables (objets recommandés), du plus récent au plus ancien
  async recentResults(limit = 200) {
    const { rows } = await this.pool.query(
      "SELECT winner, result FROM matches WHERE result IS NOT NULL AND status = 'ok' ORDER BY id DESC LIMIT $1", [limit]);
    return rows.map(r => ({ winner: r.winner, result: typeof r.result === 'string' ? JSON.parse(r.result) : r.result }));
  }

  // Données de statistiques des parties décisives (les nuls ne comptent pas, comme en local)
  async statsRows() {
    const { rows } = await this.pool.query("SELECT winner, stats FROM matches WHERE stats IS NOT NULL AND winner IS NOT NULL AND status = 'ok'");
    return rows.map(r => ({ winner: r.winner, stats: typeof r.stats === 'string' ? JSON.parse(r.stats) : r.stats }));
  }
}

// ── Fichier JSON (développement) ───────────────────────────
class FileStore {
  constructor(file) {
    this.file = file;
    this.kind = 'file';
    this.db = { players: [], matches: [], seq: { players: 0, matches: 0 } };
  }

  async init() {
    try { this.db = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { /* nouveau fichier */ }
  }

  _save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.db));
    fs.renameSync(tmp, this.file);
  }

  async createPlayer({ pseudo, country, keyHash }) {
    if (this.db.players.some(p => p.pseudo_lc === pseudo.toLowerCase() || p.key_hash === keyHash)) {
      const err = new Error('TAKEN'); err.code = 'TAKEN'; throw err;
    }
    const now = new Date().toISOString();
    const row = { id: ++this.db.seq.players, pseudo, pseudo_lc: pseudo.toLowerCase(), country, key_hash: keyHash,
                  elo: 1000, ranked_games: 0, ranked_wins: 0, ranked_losses: 0, created_at: now, last_seen: now };
    this.db.players.push(row);
    this._save();
    return publicPlayer(row);
  }

  async playerByKeyHash(keyHash) { return publicPlayer(this.db.players.find(p => p.key_hash === keyHash)); }
  async setKeyHash(id, keyHash) {
    const p = this.db.players.find(x => x.id === id);
    if (p) { p.key_hash = keyHash; this._save(); }
  }
  async playerByPseudo(pseudo) { return publicPlayer(this.db.players.find(p => p.pseudo_lc === String(pseudo).toLowerCase())); }
  async playersByIds(ids) { return this.db.players.filter(p => ids.includes(p.id)).map(publicPlayer); }

  async leaderboard() {
    return this.db.players.filter(p => p.ranked_games > 0)
      .sort((a, b) => b.elo - a.elo || b.ranked_wins - a.ranked_wins || a.id - b.id).slice(0, 500).map(publicPlayer);
  }

  async insertMatch(m, ratings = []) {
    for (const r of ratings) {
      const p = this.db.players.find(x => x.id === r.id);
      if (!p) continue;
      p.elo = r.elo; p.ranked_games++; if (r.win) p.ranked_wins++; if (r.loss) p.ranked_losses++;
    }
    const row = { id: ++this.db.seq.matches, created_at: new Date().toISOString(), mode: m.mode, status: m.status || 'ok',
                  winner: m.winner, turns: m.turns, p0: m.p0 ?? null, p1: m.p1 ?? null, submitted_by: m.submittedBy ?? null,
                  elo: m.elo || null, result: m.result || null, stats: m.stats || null };
    this.db.matches.push(row);
    this._save();
    return row.id;
  }

  async eloOf(ids) { return Object.fromEntries((await this.playersByIds(ids)).map(p => [p.id, p.elo])); }

  async listMatches({ playerId = null, limit = 30, beforeId = null } = {}) {
    let list = this.db.matches;
    if (playerId) list = list.filter(m => m.p0 === playerId || m.p1 === playerId || m.submitted_by === playerId);
    if (beforeId) list = list.filter(m => m.id < beforeId);
    return list.slice().sort((a, b) => b.id - a.id).slice(0, Math.min(100, Math.max(1, limit))).map(publicMatch);
  }

  async recentResults(limit = 200) {
    return this.db.matches.filter(m => m.result && m.status === 'ok').sort((a, b) => b.id - a.id).slice(0, limit)
      .map(m => ({ winner: m.winner, result: m.result }));
  }

  async statsRows() {
    return this.db.matches.filter(m => m.stats && m.winner !== null && m.status === 'ok').map(m => ({ winner: m.winner, stats: m.stats }));
  }
}

function createStore() {
  if (process.env.DATABASE_URL) return new PgStore(process.env.DATABASE_URL);
  return new FileStore(process.env.LEAGUE_FILE || path.join(__dirname, '..', '.data', 'league.json'));
}

module.exports = { createStore, PgStore, FileStore };
