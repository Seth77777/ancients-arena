// ============================================================
// STATISTIQUES JOUEUR  (localStorage)
// Agrégats affichés sur l'écran « Statistiques » : héros (picks/bans/winrate/KDA/dégâts/soins),
// objets et runes (winrate brut). Ne contient plus aucune donnée propre à l'ancienne IA.
// ============================================================

const Stats = (() => {
  const KEY = 'arena_stats_v1';
  // Purge unique (Phase 0 de la refonte IA) : l'ancien bot injectait ses milliers de parties
  // simulées dans arena_stats_v1. On efface une fois pour repartir sur de vraies parties humaines.
  const PURGE_FLAG = 'arena_stats_purged_old_ai_v1';

  const _emptyData = () => ({ heroes: {}, items: {}, runes: {} });
  const _emptyCur  = () => ({
    bans:      new Set(), // heroIds bannis dans cette partie
    picks:     {},        // heroId → playerIdx
    damage:    {},        // heroId → { phys, mag }
    heals:     {},        // heroId → soins totaux
    shields:   {},        // heroId → boucliers donnés
    manaSpent: {},        // heroId → mana dépensé en sorts
    items:     {},        // heroId → Set d'itemIds achetés
    kda:       {},        // heroId → { k, d, a }
    runes:     [],        // [{ runeId, playerIdx, heroId }]
  });

  let _cur  = _emptyCur();   // accumulateurs de la partie en cours
  let _data = _emptyData();  // données persistées

  function _heroEntry(id) {
    if (!_data.heroes[id])
      _data.heroes[id] = { games: 0, wins: 0, bans: 0, picks: 0,
                           dmgPhys: 0, dmgMag: 0, heals: 0, shields: 0,
                           kills: 0, deaths: 0, assists: 0 };
    const h = _data.heroes[id];
    if (h.kills   === undefined) h.kills   = 0;
    if (h.deaths  === undefined) h.deaths  = 0;
    if (h.assists === undefined) h.assists = 0;
    return h;
  }

  function _itemEntry(id) {
    if (!_data.items[id]) _data.items[id] = { picks: 0, wins: 0 };
    return _data.items[id];
  }

  function _runeEntry(id) {
    if (!_data.runes[id]) _data.runes[id] = { picks: 0, wins: 0 };
    return _data.runes[id];
  }

  return {
    load() {
      try {
        if (!localStorage.getItem(PURGE_FLAG)) {
          localStorage.removeItem(KEY);
          localStorage.setItem(PURGE_FLAG, '1');
        }
        const raw = localStorage.getItem(KEY);
        _data = raw ? JSON.parse(raw) : _emptyData();
        // Ne garde que les tables affichées (au cas où d'anciennes clés traîneraient)
        _data = { heroes: _data.heroes || {}, items: _data.items || {}, runes: _data.runes || {} };
      } catch (e) { _data = _emptyData(); }
    },

    save() {
      try { localStorage.setItem(KEY, JSON.stringify(_data)); } catch (e) {}
    },

    reset() {
      _data = _emptyData();
      this.save();
    },

    resetGame() {
      _cur = _emptyCur();
    },

    // ── Événements en partie ──────────────────────────────────

    recordBan(heroId) {
      _cur.bans.add(heroId);
    },

    recordPick(heroId, playerIdx) {
      _cur.picks[heroId] = playerIdx;
    },

    recordItemBought(heroId, itemId) {
      if (!heroId || !itemId) return;
      if (!_cur.items[heroId]) _cur.items[heroId] = new Set();
      _cur.items[heroId].add(itemId);
    },

    // Achat annulé (1.6.3)
    unrecordItemBought(heroId, itemId) {
      _cur.items[heroId]?.delete(itemId);
    },

    addDamage(heroId, amount, dmgType) {
      if (!heroId || amount <= 0) return;
      if (!_cur.damage[heroId]) _cur.damage[heroId] = { phys: 0, mag: 0 };
      if (dmgType === 'physical') _cur.damage[heroId].phys += amount;
      else                        _cur.damage[heroId].mag  += amount;
    },

    addHeal(heroId, amount) {
      if (!heroId || amount <= 0) return;
      _cur.heals[heroId] = (_cur.heals[heroId] || 0) + amount;
    },

    addShield(heroId, amount) {
      if (!heroId || amount <= 0) return;
      _cur.shields[heroId] = (_cur.shields[heroId] || 0) + amount;
    },

    addManaSpent(heroId, amount) {
      if (!heroId || amount <= 0) return;
      _cur.manaSpent[heroId] = (_cur.manaSpent[heroId] || 0) + amount;
    },

    recordKDA(heroId, k, d, a) {
      _cur.kda[heroId] = { k, d, a };
    },

    recordRunePick(runeId, playerIdx, heroId) {
      if (!runeId) return;
      _cur.runes.push({ runeId, playerIdx, heroId });
    },

    // ── Fin de partie ─────────────────────────────────────────

    recordGameEnd(winnerIdx, players, turns) {
      // Match nul : aucune donnée de victoire fiable, on n'enregistre pas la partie
      // (sinon un nul compterait comme une défaite pour les deux camps).
      if (winnerIdx === null) { this.resetGame(); return; }

      _cur.bans.forEach(id => { _heroEntry(id).bans++; });

      Object.entries(_cur.picks).forEach(([heroId, playerIdx]) => {
        const h   = _heroEntry(heroId);
        const won = winnerIdx === playerIdx;
        h.games++;
        h.picks++;
        if (won) h.wins++;
        if (_cur.damage[heroId])  { h.dmgPhys += _cur.damage[heroId].phys; h.dmgMag += _cur.damage[heroId].mag; }
        if (_cur.heals[heroId])   h.heals   += _cur.heals[heroId];
        if (_cur.shields[heroId]) h.shields += _cur.shields[heroId];
        if (_cur.kda[heroId])     { h.kills += _cur.kda[heroId].k; h.deaths += _cur.kda[heroId].d; h.assists += _cur.kda[heroId].a; }
      });

      _cur.runes.forEach(({ runeId, playerIdx }) => {
        const e = _runeEntry(runeId);
        e.picks++;
        if (winnerIdx === playerIdx) e.wins++;
      });

      Object.entries(_cur.items).forEach(([heroId, itemSet]) => {
        const playerIdx = _cur.picks[heroId];
        if (playerIdx === undefined) return;
        const won = winnerIdx === playerIdx;
        itemSet.forEach(itemId => {
          const e = _itemEntry(itemId);
          e.picks++;
          if (won) e.wins++;
        });
      });

      this.save();
      this.resetGame();
    },

    // Détail de la partie en cours, envoyé au serveur (classement en ligne) avant recordGameEnd.
    // Même contenu que ce que recordGameEnd agrège ici.
    snapshot() {
      const heroes = {};
      Object.entries(_cur.picks).forEach(([id, p]) => {
        const d = _cur.damage[id] || {}, k = _cur.kda[id] || {};
        heroes[id] = { p, phys: Math.round(d.phys || 0), mag: Math.round(d.mag || 0),
                       heal: Math.round(_cur.heals[id] || 0), shield: Math.round(_cur.shields[id] || 0),
                       k: k.k || 0, d: k.d || 0, a: k.a || 0, items: [...(_cur.items[id] || [])] };
      });
      return { bans: [..._cur.bans], heroes, runes: _cur.runes.map(r => ({ id: r.runeId, p: r.playerIdx })) };
    },

    // ── Accesseurs ────────────────────────────────────────────

    getData() { return _data; },

    getCurDamage(heroId) { const d = _cur.damage[heroId]; return d ? (d.phys + d.mag) : 0; },
    getCurHeals(heroId)  { return _cur.heals[heroId] || 0; },

    getTotalGames() {
      return Object.values(_data.heroes).reduce((m, h) => Math.max(m, h.games), 0);
    },

    getRuneStats(runeId) {
      const e = _data.runes && _data.runes[runeId];
      if (!e || !e.picks) return null;
      return { picks: e.picks, wins: e.wins, pct: Math.round(e.wins / e.picks * 100) };
    },
  };
})();

Stats.load();
Stats.resetGame();

// ============================================================
// MATCH HISTORY  (localStorage-backed, last 20 matches)
// ============================================================

const MatchHistory = (() => {
  const KEY  = 'arena_match_history_v1';
  const MAX  = 20;
  let _matches = [];

  return {
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) _matches = JSON.parse(raw);
        if (!Array.isArray(_matches)) _matches = [];
      } catch(e) { _matches = []; }
    },
    save(match) {
      _matches.unshift(match);
      if (_matches.length > MAX) _matches = _matches.slice(0, MAX);
      try { localStorage.setItem(KEY, JSON.stringify(_matches)); } catch(e) {}
    },
    getAll() { return _matches; },
    clear() { _matches = []; try { localStorage.removeItem(KEY); } catch(e) {} },
  };
})();

MatchHistory.load();
