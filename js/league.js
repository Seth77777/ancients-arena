// ============================================================
// CLASSEMENT EN LIGNE — profil à clé, parties classées (ELO), historique et stats partagés
// Serveur : server/league.js (routes /api/...) + événements socket de server.js.
// ============================================================

const League = (() => {
  const LS_KEY = 'aa_profile';           // { key, player } — la clé reste sur ce PC
  const IS_DEV = /dev\.html$/.test(location.pathname);

  // Codes pays ISO 3166-1 (noms affichés dans la langue choisie par Intl.DisplayNames)
  const COUNTRIES = ('AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ ' +
    'DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI ' +
    'KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NZ OM PA ' +
    'PE PF PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ ' +
    'UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW').split(' ');

  // Paliers d'après l'ELO
  const TIERS = [
    { min: 1400, id: 'diamond',  name: 'Diamant', icon: '💎', color: '#79c0ff' },
    { min: 1250, id: 'platinum', name: 'Platine', icon: '🔷', color: '#56d4c8' },
    { min: 1100, id: 'gold',     name: 'Or',      icon: '🥇', color: '#f0c040' },
    { min: 950,  id: 'silver',   name: 'Argent',  icon: '🥈', color: '#c9d1d9' },
    { min: -1e9, id: 'bronze',   name: 'Bronze',  icon: '🥉', color: '#d18b47' },
  ];

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = () => (window.I18N?.lang === 'ko' || localStorage.getItem('aa_lang') === 'ko' ? 'ko' : 'fr');
  let _names = null, _namesLang = null;
  function countryName(code) {
    if (_namesLang !== lang()) { try { _names = new Intl.DisplayNames([lang()], { type: 'region' }); } catch (e) { _names = null; } _namesLang = lang(); }
    try { return (_names && _names.of(code)) || code; } catch (e) { return code; }
  }
  // Drapeau : image (Windows n'affiche pas les émojis de drapeaux), code pays en secours
  const flag = code => (code
    ? `<img class="lg-flag" src="https://flagcdn.com/w40/${esc(code.toLowerCase())}.png" alt="${esc(code)}" title="${esc(countryName(code))}" onerror="this.replaceWith(document.createTextNode('${esc(code)}'))">`
    : '');
  const tierOf = elo => TIERS.find(t => elo >= t.min);
  const tierBadge = elo => { const t = tierOf(elo); return `<span class="lg-tier lg-tier--${t.id}" style="--tc:${t.color}">${t.icon} <span>${t.name}</span></span>`; };
  // Pseudo + drapeau (HTML échappé) — utilisé comme libellé d'équipe
  const nameHtml = p => (p ? `<span class="lg-name">${flag(p.country)}<span class="lg-pseudo" data-i18n-skip>${esc(p.pseudo)}</span></span>` : '');

  // ── Profil local ──
  let _profile = null;
  try { _profile = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { _profile = null; }
  const saveProfile = p => { _profile = p; try { p ? localStorage.setItem(LS_KEY, JSON.stringify(p)) : localStorage.removeItem(LS_KEY); } catch (e) {} };

  async function api(path, { method = 'GET', body, auth = false } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (auth && _profile?.key) headers['x-player-key'] = _profile.key;
    const res = await fetch('/api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) { const err = new Error(data.error || 'HTTP ' + res.status); err.code = data.error; err.status = res.status; throw err; }
    return data;
  }

  // Rafraîchit le profil (ELO à jour) ; une clé invalide (réinitialisée) déconnecte
  async function refreshProfile() {
    if (!_profile?.key) return null;
    try {
      const d = await api('/login', { method: 'POST', body: { key: _profile.key } });
      saveProfile({ key: d.key, player: d.player });
    } catch (e) {
      if (e.status === 404) saveProfile(null);
    }
    renderMenuChip();
    return _profile;
  }

  // ── Fin de partie : envoi du résultat ──
  let _reported = false;
  function compactResult(game) {
    return {
      players: game.players.map(p => (p.heroes || []).filter(Boolean).map(h => ({
        id: h.id, k: h.kills || 0, d: h.deaths || 0, a: h.assists || 0,
        gold: Math.round(h.totalGoldEarned || h.gold || 0),
        dmg: Math.round(Stats.getCurDamage(h.id)), heal: Math.round(Stats.getCurHeals(h.id)),
        items: [...(h.items || [])], rune: h.runeId || null,
      }))),
    };
  }

  // Libellés d'équipe : pseudos en ligne
  function labelResult(result) {
    const om = window.OnlineMode;
    if (!om?.active || !om.players) return;
    result.players.forEach((p, i) => { if (om.players[i]) p.label = nameHtml(om.players[i]); });
    if (result.winner !== null && om.players[result.winner]) result.winnerName = om.players[result.winner].pseudo;
  }

  // Appelé à la fin de chaque partie (hôte / local : avant Stats.recordGameEnd ; invité : à réception)
  function onGameEnd(game, result) {
    labelResult(result);
    if (_reported || IS_DEV) return;
    _reported = true;
    const om = window.OnlineMode;
    if (om?.active) {
      const payload = om.isHost
        ? { winner: result.winner, turns: result.turns, result: compactResult(game), stats: Stats.snapshot() }
        : { winner: result.winner };
      om.socket?.emit('match-report', payload);
      setGameOverTag(om.ranked ? '⏳ Calcul de l\'ELO…' : '⏳ Enregistrement…', 'wait');
      return;
    }
    if (!_profile?.key) { setGameOverTag('💡 Crée un profil pour enregistrer tes parties en ligne', 'muted'); return; }
    api('/matches', { method: 'POST', auth: true,
      body: { winner: result.winner, turns: result.turns, result: compactResult(game), stats: Stats.snapshot() } })
      .then(() => setGameOverTag('✅ Partie enregistrée en ligne', 'ok'))
      .catch(() => setGameOverTag('⚠ Serveur injoignable : partie gardée sur ce PC', 'warn'));
  }

  // Réponse du serveur après une partie en ligne
  function onMatchRecorded(d) {
    const om = window.OnlineMode, me = om?.playerIdx;
    if (d.status === 'contested') { setGameOverTag('⚠ Résultats différents : partie non classée', 'warn'); return; }
    if (d.elo && (me === 0 || me === 1)) {
      const delta = d.elo.after[me] - d.elo.before[me];
      setGameOverTag(`<span>🏆 Partie classée</span> <b class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : '−'}${Math.abs(delta)}</b> <span>ELO</span> <span class="lg-go-elo">→ ${d.elo.after[me]}</span> ${tierBadge(d.elo.after[me])}`, 'elo');
      refreshProfile();
      return;
    }
    setGameOverTag('✅ Partie enregistrée en ligne', 'ok');
  }

  function setGameOverTag(html, kind) {
    let el = document.getElementById('gameover-league');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gameover-league';
      document.getElementById('gameover-banner')?.appendChild(el);
    }
    el.className = 'lg-go-tag lg-go-tag--' + kind;
    el.innerHTML = html;
  }

  // ── Affichage d'une partie du serveur au format de l'historique local ──
  function fmtDate(iso) {
    return new Date(iso).toLocaleDateString(lang() === 'ko' ? 'ko-KR' : 'fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function hydrate(m, players) {
    const label = i => {
      const p = players[m['p' + i]];
      if (p) return nameHtml(p);
      return m.mode === 'local' ? `Joueur ${i + 1}` : 'Invité';
    };
    return {
      date: fmtDate(m.date), turns: m.turns, winner: m.winner,
      players: [0, 1].map(i => ({
        label: label(i), won: m.winner === i,
        heroes: (m.result?.players?.[i] || []).map(h => {
          const t = HERO_TYPES[h.id] || {};
          return { name: t.name || h.id, portrait: t.portrait || null, colorFill: t.colorFill || '#555',
                   kills: h.k, deaths: h.d, assists: h.a, totalGold: h.gold, damageDealt: h.dmg, healingDone: h.heal,
                   items: h.items || [], runeId: h.rune };
        }),
      })),
    };
  }
  const MODE_BADGES = {
    ranked: '<span class="lg-mode lg-mode--ranked">🏆 Classée</span>',
    online: '<span class="lg-mode lg-mode--online">🌐 En ligne</span>',
    local:  '<span class="lg-mode lg-mode--local">💻 Local</span>',
  };
  const STATUS_BADGES = {
    abandon:   '<span class="lg-status">🏳 Abandon</span>',
    contested: '<span class="lg-status lg-status--bad">⚠ Contestée</span>',
  };
  // En-tête d'une partie du serveur : mode, joueurs, ELO gagné / perdu
  function matchHeader(m, players) {
    const elo = m.elo
      ? [0, 1].map(i => { const d = m.elo.after[i] - m.elo.before[i]; const p = players[m['p' + i]];
          return p ? `<span class="lg-elo-delta ${d >= 0 ? 'up' : 'down'}">${esc(p.pseudo)} ${d >= 0 ? '+' : '−'}${Math.abs(d)}</span>` : ''; }).join('')
      : '';
    const by = m.mode === 'local' && players[m.submittedBy] ? `<span class="lg-by">${nameHtml(players[m.submittedBy])}</span>` : '';
    return `${MODE_BADGES[m.mode] || ''}${STATUS_BADGES[m.status] || ''}${by}${elo}`;
  }

  // ── Puce de profil du menu principal ──
  function renderMenuChip() {
    let chip = document.getElementById('lg-menu-chip');
    if (!chip) {
      chip = document.createElement('button');
      chip.id = 'lg-menu-chip';
      chip.addEventListener('click', () => openProfile());
      document.getElementById('menu-screen')?.appendChild(chip);
    }
    const p = _profile?.player;
    chip.innerHTML = p
      ? `${flag(p.country)}<span class="lg-chip-name" data-i18n-skip>${esc(p.pseudo)}</span>${tierBadge(p.elo)}<span class="lg-chip-elo">${p.elo}</span>`
      : '<span class="lg-chip-ico">👤</span><span>Créer mon profil</span>';
    chip.classList.toggle('is-guest', !p);
  }

  // ── Écran Profil ──
  let _justCreatedKey = null;

  function countryOptions(selected) {
    const list = COUNTRIES.map(c => ({ c, n: countryName(c) })).sort((a, b) => a.n.localeCompare(b.n, lang()));
    return list.map(({ c, n }) => `<option value="${c}"${c === selected ? ' selected' : ''}>${esc(n)}</option>`).join('');
  }

  function defaultCountry() {
    const m = (navigator.language || '').match(/-([A-Z]{2})$/i);
    return m && COUNTRIES.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : (lang() === 'ko' ? 'KR' : 'FR');
  }

  const ERRORS = {
    PSEUDO: 'Pseudo invalide : 3 à 16 caractères (lettres, chiffres, espace, _ - .)',
    COUNTRY: 'Choisis un pays.',
    TAKEN: 'Ce pseudo est déjà pris.',
    LIMIT: 'Trop de profils créés depuis cette connexion. Réessaie plus tard.',
    KEY: 'Clé inconnue. Vérifie-la (format AA-XXXX-XXXX-XXXX-XXXX).',
  };
  const errMsg = e => ERRORS[e?.code] || 'Serveur injoignable. Réessaie dans un instant.';

  function openProfile() {
    showScreen('profile-screen');
    renderProfile();
    if (_profile) refreshProfile().then(() => renderProfile());
  }

  function renderProfile() {
    const body = document.getElementById('profile-body');
    if (!body) return;
    const p = _profile?.player;
    if (!p) {
      body.innerHTML = `
        <div class="lg-auth">
          <form class="lg-card" id="lg-create">
            <h3>✨ Créer mon profil</h3>
            <p class="lg-hint">Pas de compte ni d'e-mail : tu reçois une clé secrète qui te connecte.</p>
            <label for="lg-pseudo">Pseudo</label>
            <input id="lg-pseudo" maxlength="16" autocomplete="nickname" required>
            <label for="lg-country">Pays</label>
            <select id="lg-country">${countryOptions(defaultCountry())}</select>
            <button class="menu-btn lg-btn">Créer</button>
            <div class="lg-error" id="lg-create-err"></div>
          </form>
          <form class="lg-card" id="lg-login">
            <h3>🔑 J'ai déjà une clé</h3>
            <p class="lg-hint">Colle ta clé pour retrouver ton profil sur ce PC.</p>
            <label for="lg-key">Clé</label>
            <input id="lg-key" placeholder="AA-XXXX-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" required>
            <button class="menu-btn lg-btn">Se connecter</button>
            <div class="lg-error" id="lg-login-err"></div>
          </form>
        </div>`;
      body.querySelector('#lg-create').addEventListener('submit', async e => {
        e.preventDefault();
        const err = body.querySelector('#lg-create-err'); err.textContent = '';
        try {
          const d = await api('/profile', { method: 'POST', body: { pseudo: body.querySelector('#lg-pseudo').value, country: body.querySelector('#lg-country').value } });
          saveProfile({ key: d.key, player: d.player });
          _justCreatedKey = d.key;
          renderMenuChip(); renderProfile();
        } catch (ex) { err.textContent = errMsg(ex); }
      });
      body.querySelector('#lg-login').addEventListener('submit', async e => {
        e.preventDefault();
        const err = body.querySelector('#lg-login-err'); err.textContent = '';
        try {
          const d = await api('/login', { method: 'POST', body: { key: body.querySelector('#lg-key').value } });
          saveProfile({ key: d.key, player: d.player });
          renderMenuChip(); renderProfile();
        } catch (ex) { err.textContent = errMsg(ex); }
      });
      return;
    }

    const games = p.rankedGames, wr = games ? Math.round(p.rankedWins / games * 100) : null;
    const t = tierOf(p.elo);
    body.innerHTML = `
      ${_justCreatedKey ? keyBox(_justCreatedKey, true) : ''}
      <div class="lg-profile-card" style="--tc:${t.color}">
        <div class="lg-pc-flag">${flag(p.country)}</div>
        <div class="lg-pc-main">
          <div class="lg-pc-name" data-i18n-skip>${esc(p.pseudo)}</div>
          <div class="lg-pc-country">${esc(countryName(p.country))}</div>
        </div>
        <div class="lg-pc-elo"><span class="lg-pc-elo-n">${p.elo}</span><span class="lg-pc-elo-l">ELO</span>${tierBadge(p.elo)}</div>
      </div>
      <div class="lg-kpis">
        <div class="lg-kpi"><b>${games}</b><span>Parties classées</span></div>
        <div class="lg-kpi"><b class="up">${p.rankedWins}</b><span>Victoires</span></div>
        <div class="lg-kpi"><b class="down">${p.rankedLosses}</b><span>Défaites</span></div>
        <div class="lg-kpi"><b>${wr === null ? '—' : wr + '%'}</b><span>Taux de victoire</span></div>
      </div>
      <div class="lg-actions">
        <button class="action-btn" id="lg-show-key">🔑 Voir ma clé</button>
        <button class="action-btn" id="lg-logout">↩ Se déconnecter</button>
      </div>
      <div id="lg-key-slot"></div>
      <h3 class="lg-section-title">📜 Mes dernières parties</h3>
      <div id="lg-profile-matches" class="lg-loading">Chargement…</div>`;
    body.querySelector('#lg-show-key').addEventListener('click', () => {
      const slot = body.querySelector('#lg-key-slot');
      slot.innerHTML = slot.innerHTML ? '' : keyBox(_profile.key, false);
      bindKeyBox(slot);
    });
    body.querySelector('#lg-logout').addEventListener('click', () => {
      if (!confirm('Se déconnecter ? Garde bien ta clé : sans elle, impossible de retrouver ton profil.')) return;
      saveProfile(null); _justCreatedKey = null;
      renderMenuChip(); renderProfile();
    });
    bindKeyBox(body);
    api('/players/' + encodeURIComponent(p.pseudo))
      .then(d => { renderMatchList(body.querySelector('#lg-profile-matches'), d.matches.slice(0, 10), d.players); })
      .catch(() => { body.querySelector('#lg-profile-matches').textContent = 'Serveur injoignable.'; });
  }

  function keyBox(key, fresh) {
    return `
      <div class="lg-keybox${fresh ? ' is-fresh' : ''}">
        ${fresh ? '<div class="lg-keybox-title">🎉 Profil créé ! Voici ta clé :</div>' : ''}
        <div class="lg-key-row"><code class="lg-key" data-i18n-skip>${esc(key)}</code><button class="action-btn lg-copy" data-key="${esc(key)}">📋 Copier</button></div>
        <div class="lg-keybox-warn">⚠ Garde-la précieusement (capture d'écran, note…) : c'est ton seul moyen de retrouver ton profil sur un autre PC. Ne la donne à personne.</div>
        ${fresh ? '<button class="action-btn lg-key-ok">C\'est noté</button>' : ''}
      </div>`;
  }

  function bindKeyBox(root) {
    root.querySelectorAll('.lg-copy').forEach(b => b.addEventListener('click', () => {
      navigator.clipboard?.writeText(b.dataset.key).then(() => { b.textContent = '✅ Copiée'; setTimeout(() => { b.textContent = '📋 Copier'; }, 1500); });
    }));
    root.querySelectorAll('.lg-key-ok').forEach(b => b.addEventListener('click', () => { _justCreatedKey = null; renderProfile(); }));
  }

  // Liste de parties du serveur (historique, profil)
  function renderMatchList(el, matches, players) {
    if (!el) return;
    el.classList.remove('lg-loading');
    if (!matches.length) { el.innerHTML = '<div class="lg-empty">Aucune partie enregistrée.</div>'; return; }
    el.innerHTML = matches.map(m => {
      const r = hydrate(m, players);
      const winnerLabel = m.winner === null ? 'Match nul' : `${r.players[m.winner].label} gagne`;
      const board = r.players.some(p => p.heroes.length) ? renderScoreboard(r) : '';
      return `
        <div class="history-entry">
          <div class="history-entry-header">
            <span>${r.date}</span>
            <span class="lg-match-badges">${matchHeader(m, players)}</span>
            <span class="history-entry-winner">${winnerLabel}</span>
          </div>
          ${board}
        </div>`;
    }).join('');
  }

  // ── Classement ──
  let _lbCountry = 'all', _lbCache = null;
  async function openLeaderboard() {
    showScreen('leaderboard-screen');
    const body = document.getElementById('leaderboard-body');
    body.innerHTML = '<div class="lg-loading">Chargement…</div>';
    try { _lbCache = (await api('/leaderboard')).players; }
    catch (e) { body.innerHTML = '<div class="lg-empty">Serveur injoignable.</div>'; return; }
    renderLeaderboard();
  }

  function renderLeaderboard() {
    const body = document.getElementById('leaderboard-body');
    const all = _lbCache || [];
    const countries = [...new Set(all.map(p => p.country))].sort((a, b) => countryName(a).localeCompare(countryName(b), lang()));
    if (_lbCountry !== 'all' && !countries.includes(_lbCountry)) _lbCountry = 'all';
    const list = _lbCountry === 'all' ? all : all.filter(p => p.country === _lbCountry);
    const me = _profile?.player?.id;
    const rows = list.map((p, i) => {
      const wr = p.rankedGames ? Math.round(p.rankedWins / p.rankedGames * 100) : 0;
      const medal = ['🥇', '🥈', '🥉'][i] || '';
      return `
        <tr class="${p.id === me ? 'is-me' : ''}${i < 3 ? ' is-top' : ''}">
          <td class="lg-rank">${medal || i + 1}</td>
          <td class="lg-player">${nameHtml(p)}</td>
          <td>${tierBadge(p.elo)}</td>
          <td class="lg-elo">${p.elo}</td>
          <td>${p.rankedGames}</td>
          <td><span class="up">${p.rankedWins}</span> / <span class="down">${p.rankedLosses}</span></td>
          <td>${wr}%</td>
        </tr>`;
    }).join('');
    body.innerHTML = `
      <div class="lg-lb-toolbar">
        <label for="lg-lb-country">Pays</label>
        <select id="lg-lb-country">
          <option value="all">🌍 Tous les pays</option>
          ${countries.map(c => `<option value="${c}"${c === _lbCountry ? ' selected' : ''}>${esc(countryName(c))}</option>`).join('')}
        </select>
        <span class="lg-lb-count"><b>${list.length}</b> <span>joueurs classés</span></span>
      </div>
      ${list.length ? `
      <table class="lg-lb-table">
        <thead><tr><th>#</th><th>Joueur</th><th>Palier</th><th>ELO</th><th>Parties</th><th>V / D</th><th>WR</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>` : '<div class="lg-empty">Personne n\'est encore classé : lance une partie classée depuis « Jouer en ligne » !</div>'}`;
    body.querySelector('#lg-lb-country').addEventListener('change', e => { _lbCountry = e.target.value; renderLeaderboard(); });
  }

  // ── Partie classée (écran « Jouer en ligne ») ──
  let _queueing = false;
  function renderRankedBox() {
    const box = document.getElementById('online-ranked');
    if (!box) return;
    const p = _profile?.player;
    if (!p) {
      box.innerHTML = `<div class="lg-rk-title">🏆 Partie classée</div>
        <div class="lg-rk-text">Crée ton profil pour jouer en classé et apparaître dans le classement.</div>
        <button class="menu-btn lg-btn" id="lg-rk-profile">👤 Créer mon profil</button>`;
      box.querySelector('#lg-rk-profile').addEventListener('click', openProfile);
      return;
    }
    box.innerHTML = _queueing
      ? `<div class="lg-rk-title">🏆 Partie classée</div>
         <div class="lg-rk-text lg-rk-wait"><span class="lg-spinner"></span><span>Recherche d'un adversaire…</span></div>
         <button class="menu-btn lg-btn lg-btn--ghost" id="lg-rk-cancel">Annuler</button>`
      : `<div class="lg-rk-title">🏆 Partie classée</div>
         <div class="lg-rk-text">${nameHtml(p)} ${tierBadge(p.elo)} <b>${p.elo}</b> <span>ELO</span></div>
         <button class="menu-btn lg-btn" id="lg-rk-join">⚔ Chercher un adversaire</button>`;
    box.querySelector('#lg-rk-join')?.addEventListener('click', joinQueue);
    box.querySelector('#lg-rk-cancel')?.addEventListener('click', leaveQueue);
  }

  function joinQueue() {
    const om = window.OnlineMode;
    if (!om?.socket || !_profile?.key) return;
    om.socket.emit('ranked-join', { key: _profile.key }, res => {
      if (res?.error) {
        const err = document.getElementById('online-error');
        err.textContent = res.error === 'KEY' ? 'Profil introuvable : reconnecte-toi avec ta clé.' : 'Impossible de rejoindre la file.';
        err.classList.remove('hidden');
        return;
      }
      _queueing = true; renderRankedBox();
    });
  }

  function leaveQueue() {
    window.OnlineMode?.socket?.emit('ranked-leave');
    _queueing = false; renderRankedBox();
  }

  // Adversaire trouvé : la partie démarre comme une partie privée
  function onRankedMatched(d) {
    _queueing = false;
    const opp = d.players[1 - d.playerIdx];
    const box = document.getElementById('online-ranked');
    if (box) box.innerHTML = `<div class="lg-rk-title">🏆 Partie classée</div>
      <div class="lg-rk-text lg-rk-found"><span>Adversaire trouvé :</span> ${nameHtml(opp)} <b>${opp?.elo ?? ''}</b></div>`;
  }

  // ── Objets recommandés (boutique) : chargés au démarrage, rafraîchis toutes les 5 min au plus ──
  let _reco = null, _recoAt = 0;
  function loadRecommendations() {
    if (Date.now() - _recoAt < 300000) return;
    _recoAt = Date.now();
    api('/recommendations').then(d => { _reco = d; }).catch(() => { _recoAt = 0; });
  }
  // Données d'un héros, ou null s'il n'a encore aucune partie (la boutique s'ouvre alors comme avant)
  function recoFor(heroId) {
    const r = _reco?.heroes?.[heroId];
    if (!r || typeof EQUIPMENT === 'undefined') return null;
    const items = r.items.filter(i => EQUIPMENT[i.id] && !EQUIPMENT[i.id].notBuyable);
    return items.length ? { games: r.games, matches: _reco.matches, items } : null;
  }
  loadRecommendations();

  return {
    get profile() { return _profile; },
    loadRecommendations, recoFor,
    esc, flag, nameHtml, tierBadge, countryName, api, hydrate, matchHeader, renderMatchList,
    refreshProfile, renderMenuChip, openProfile, openLeaderboard, renderRankedBox, leaveQueue,
    onGameEnd, onMatchRecorded, onRankedMatched,
    resetGameReport() { _reported = false; },
  };
})();

window.League = League;
