// ============================================================
// APPLI DE BUREAU — ajouts dans la page du jeu (rien dans un navigateur ordinaire)
// Utilise window.aaDesktop (desktop/preload.js) :
// - écran « Jouer en ligne » : encart « Jouer avec un ami » → Héberger une partie (lien Internet
//   + adresses réseau local / Hamachi, à copier) ou Rejoindre un ami (lien collé → la fenêtre
//   charge le serveur de l'ami) ; sur le serveur d'un ami : « Quitter ce serveur ».
// - bandeau de mise à jour (nouvelle version GitHub) : Télécharger → Redémarrer et installer.
// Paramètres d'adresse lus au chargement (posés par desktop/main.js) :
//   ?desktopOnline=1 → ouvre l'écran en ligne ; ?desktopError=… → message d'erreur.
// Textes en français : traduits en coréen par js/i18n.js (js/i18n/ko-ui.js).
// ============================================================
(function () {
  'use strict';
  const D = window.aaDesktop;
  if (!D) return;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id);

  // ── Encart « Jouer avec un ami » (écran en ligne) ─────────
  function buildBox() {
    const box = document.createElement('div');
    box.id = 'desktop-friends';
    box.innerHTML = `
      <div class="online-sep"><span>Jouer avec un ami</span></div>
      <div id="dsk-own">
        <div id="dsk-idle">
          <p class="dsk-hint">Un joueur héberge la partie, l'autre le rejoint avec le lien. Ensuite, l'hôte crée une partie privée et donne le code.</p>
          <div class="dsk-row">
            <button id="dsk-btn-host" class="menu-btn">Héberger une partie</button>
            <button id="dsk-btn-join-open" class="menu-btn">Rejoindre un ami</button>
          </div>
          <div id="dsk-join" class="hidden">
            <div class="dsk-row">
              <input id="dsk-join-addr" placeholder="Lien de ton ami (ex : xxx.trycloudflare.com)">
              <button id="dsk-btn-join" class="menu-btn">Rejoindre</button>
            </div>
          </div>
        </div>
        <div id="dsk-hosting" class="hidden">
          <p class="dsk-hint">Tu héberges. Envoie ce lien à ton ami (dans l'appli : « Rejoindre un ami »), puis crée une partie privée ci-dessous et donne-lui le code. Garde l'appli ouverte.</p>
          <div id="dsk-tunnel"></div>
          <div id="dsk-addrs"></div>
          <div id="dsk-logs" class="dsk-logs"></div>
          <button id="dsk-btn-stop" class="menu-btn dsk-secondary">Arrêter l'hébergement</button>
        </div>
      </div>
      <div id="dsk-remote" class="hidden">
        <p class="dsk-hint">Connecté au serveur de ton ami. Entre le code de sa partie ci-dessous.</p>
        <p class="dsk-hint"><b id="dsk-remote-url"></b></p>
        <button id="dsk-btn-leave" class="menu-btn dsk-secondary">Quitter ce serveur</button>
      </div>
      <p id="dsk-error" class="dsk-error hidden"></p>`;
    const status = $('online-status');
    status.parentNode.insertBefore(box, status.nextSibling);

    if (D.own) {
      $('dsk-btn-host').addEventListener('click', async () => { showHost(await D.host()); });
      $('dsk-btn-stop').addEventListener('click', async () => { showHost(await D.stopHost()); });
      $('dsk-btn-join-open').addEventListener('click', () => {
        $('dsk-join').classList.toggle('hidden');
        $('dsk-join-addr').focus();
      });
      const join = async () => {
        const addr = $('dsk-join-addr').value.trim();
        if (!addr) return;
        try { localStorage.setItem('aa_desktop_last_join', addr); } catch (e) { /* stockage indisponible */ }
        showError('');
        $('dsk-btn-join').disabled = true;
        const r = await D.join(addr);
        $('dsk-btn-join').disabled = false;
        if (r && r.error) showError(r.error);
      };
      $('dsk-btn-join').addEventListener('click', join);
      $('dsk-join-addr').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
      try { $('dsk-join-addr').value = localStorage.getItem('aa_desktop_last_join') || ''; } catch (e) { /* idem */ }
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-copy]');
        if (!b) return;
        D.copy(b.dataset.copy);
        b.textContent = 'Copié !';
        setTimeout(() => { b.textContent = 'Copier'; }, 1500);
      });
      D.onHost(showHost);
    } else {
      $('dsk-own').classList.add('hidden');
      $('dsk-remote').classList.remove('hidden');
      $('dsk-btn-leave').addEventListener('click', () => D.leave());
    }
  }

  function showError(msg) {
    const el = $('dsk-error');
    el.textContent = msg;
    el.classList.toggle('hidden', !msg);
  }

  function addrRow(url, note, main) {
    return `<div class="dsk-addr${main ? ' dsk-main' : ''}"><span><code>${esc(url)}</code> <small>${esc(note)}</small></span>`
         + `<button data-copy="${esc(url)}">Copier</button></div>`;
  }

  function showHost(h) {
    if (!D.own || !h) return;
    $('dsk-idle').classList.toggle('hidden', h.active);
    $('dsk-hosting').classList.toggle('hidden', !h.active);
    if (!h.active) return;
    $('dsk-tunnel').innerHTML = h.tunnelUrl
      ? addrRow(h.tunnelUrl, 'lien Internet', true)
      : '<p class="dsk-hint">Création du lien Internet… (quelques secondes)</p>';
    $('dsk-addrs').innerHTML = (h.addresses || []).map(a =>
      addrRow(`http://${a.ip}:${h.port}`, a.hamachi ? 'Hamachi' : 'réseau local', false)).join('');
    $('dsk-logs').textContent = h.tunnelUrl ? '' : (h.logs || []).join('\n');
  }

  // ── Bandeau de mise à jour ────────────────────────────────
  function buildUpdateBanner() {
    const el = document.createElement('div');
    el.id = 'desktop-update';
    el.className = 'hidden';
    el.innerHTML = '<span id="dsk-upd-text"></span>'
      + '<button id="dsk-upd-dl" class="hidden">Télécharger</button>'
      + '<button id="dsk-upd-go" class="hidden">Redémarrer et installer</button>'
      + '<button id="dsk-upd-apply" class="hidden">Appliquer</button>'
      + '<button id="dsk-upd-close" title="Plus tard">✕</button>';
    document.body.appendChild(el);
    $('dsk-upd-dl').addEventListener('click', () => D.updateDownload());
    $('dsk-upd-go').addEventListener('click', () => D.updateInstall());
    $('dsk-upd-apply').addEventListener('click', () => D.updateInstall());
    $('dsk-upd-close').addEventListener('click', () => { updClosedFor = updKey; el.classList.add('hidden'); });
  }

  let updClosedFor = null, updKey = null;
  const fmtSize = b => b >= 1e6 ? `${(b / 1e6).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1e3))} Ko`;
  function showUpdate(u) {
    const el = $('desktop-update');
    if (!el || !u) return;
    const show = ['available', 'progress', 'ready'].includes(u.state);
    // content : fichiers du jeu seulement (Appliquer = recharger la page) ; shell : installeur complet
    const isContent = u.kind === 'content';
    $('dsk-upd-dl').classList.toggle('hidden', u.state !== 'available');
    $('dsk-upd-go').classList.toggle('hidden', u.state !== 'ready' || isContent);
    $('dsk-upd-apply').classList.toggle('hidden', u.state !== 'ready' || !isContent);
    // Chaque texte est un nœud entier, pour la traduction (nombres et version à part)
    const text = $('dsk-upd-text');
    const size = isContent && u.bytes != null ? ` <small>(${fmtSize(u.bytes)})</small>` : '';
    if (u.state === 'available')     text.innerHTML = `<span>Nouvelle version disponible :</span> <b>${esc(u.version)}</b>${size}`;
    else if (u.state === 'progress') text.innerHTML = `<span>Téléchargement de la mise à jour…</span> <b>${u.percent || 0} %</b>`;
    else if (u.state === 'ready')    text.innerHTML = `<span>Mise à jour prête :</span> <b>${esc(u.version)}</b>`;
    // Fermé avec ✕ : reste caché pour cette étape (disponible / téléchargement / prête)
    updKey = u.state + u.version;
    el.classList.toggle('hidden', !show || updClosedFor === updKey);
  }

  window.addEventListener('DOMContentLoaded', async () => {
    buildBox();
    buildUpdateBanner();
    const info = await D.info();
    if (!D.own) $('dsk-remote-url').textContent = info.server || '';
    showHost(info.host);
    showUpdate(info.update);
    D.onUpdate(showUpdate);

    // Paramètres posés par l'appli, puis retirés de l'adresse (un rechargement ne les rejoue pas)
    const q = new URLSearchParams(location.search);
    if (q.has('desktopOnline') || q.has('desktopError')) {
      history.replaceState(null, '', location.pathname);
      $('btn-menu-online')?.click();
      if (q.get('desktopError')) showError(q.get('desktopError'));
    }
  });
})();
