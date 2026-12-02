// ============================================================
// LANGUES — traduction de l'interface À L'AFFICHAGE
//
// Le moteur (engine/) et l'IA restent entièrement en français et ne sont pas modifiés :
// la traduction se fait côté navigateur, en trois temps.
//   1. Données (noms/descriptions des héros, sorts, objets, runes) : remplacées EN PLACE dans
//      HERO_TYPES / ROLE_BASES / EQUIPMENT / RUNES au chargement, avant toute partie. Aucune règle
//      ne lit ces textes (vérifié : aucune comparaison sur .name / .description dans engine/).
//   2. Tout texte inséré dans la page (HTML statique, innerHTML des écrans, journal de combat,
//      attributs title/placeholder) est traduit par un MutationObserver :
//        - correspondance exacte (dictionnaire « texte FR → traduction ») ;
//        - sinon gabarits « {0} attaque {1} — {2} dégâts physiques » → expressions régulières,
//          les valeurs capturées étant elles-mêmes traduites (noms, « CRITIQUE »...).
//   3. alert()/confirm() : message traduit avant affichage.
// Langue choisie au menu principal, mémorisée dans localStorage ('aa_lang'), appliquée au
// rechargement de la page. Packs de langue : js/i18n/<langue>-*.js (I18N_PACKS.<langue>).
// ============================================================

(function () {
  'use strict';

  const STORAGE_KEY = 'aa_lang';
  const LANGS = { fr: { label: 'Français' }, ko: { label: '한국어' } };

  let lang = 'fr';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && LANGS[saved]) lang = saved;
  } catch (e) { /* stockage indisponible : français */ }

  const I18N = window.I18N = {
    lang,
    LANGS,
    setLang(l) {
      if (!LANGS[l] || l === lang) return;
      try { localStorage.setItem(STORAGE_KEY, l); } catch (e) { /* ignoré */ }
      location.reload();
    },
    t: s => s,          // remplacé ci-dessous si une langue autre que le français est active
  };

  // Le sélecteur de langue est toujours affiché (même en français)
  function buildLangSwitch() {
    const host = document.getElementById('menu-content');
    if (!host || document.getElementById('lang-switch')) return;
    const box = document.createElement('div');
    box.id = 'lang-switch';
    box.setAttribute('data-i18n-skip', '');
    Object.entries(LANGS).forEach(([code, { label }]) => {
      const b = document.createElement('button');
      b.className = 'lang-btn' + (code === lang ? ' active' : '');
      b.textContent = `🌐 ${label}`;
      b.addEventListener('click', () => I18N.setLang(code));
      box.appendChild(b);
    });
    host.appendChild(box);
  }

  const pack = lang === 'fr' ? null : (window.I18N_PACKS || {})[lang];
  if (!pack) { buildLangSwitch(); return; }

  document.documentElement.lang = lang;

  // ── Dictionnaires ───────────────────────────────────────────
  const HAS_LETTER = /[A-Za-zÀ-ÿŒœ]/;
  const norm = s => s.replace(/[\s ]+/g, ' ').trim();
  const exact = new Map();     // texte FR normalisé → traduction
  const patterns = [];         // gabarits compilés, du plus spécifique au plus général

  function addExact(fr, tr) {
    if (typeof fr !== 'string' || typeof tr !== 'string') return;
    const k = norm(fr);
    if (k && k !== tr) exact.set(k, tr);
  }

  // Gabarit FR : {0} = texte quelconque, {0:n} = nombre, {0:s} = « s » de pluriel facultatif.
  // Gabarit traduit : {0}, ou {0|이} {0|을} {0|은} {0|와} {0|로} pour la particule coréenne
  // accordée automatiquement à la dernière syllabe de la valeur (이/가, 을/를, 은/는, 과/와, 으로/로).
  const TOKEN = /\{(\d+)(?::([ns]))?\}/g;
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function addPattern(fr, tr) {
    fr = norm(fr);
    let re = '^', last = 0, m;
    const lits = [], idx = [];
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(fr))) {
      const lit = fr.slice(last, m.index);
      re += escRe(lit); lits.push(lit);
      re += m[2] === 'n' ? '([−+-]?[\\d.,]+)' : m[2] === 's' ? '(s?)' : '(.*?)';
      idx.push(+m[1]);
      last = TOKEN.lastIndex;
    }
    const tail = fr.slice(last);
    re += escRe(tail) + '$'; lits.push(tail);
    const staticText = lits.join('');
    if (!HAS_LETTER.test(staticText)) return;           // rien de traduisible hors valeurs
    const lit = lits.reduce((a, b) => (b.length > a.length ? b : a), '');
    patterns.push({ re: new RegExp(re), idx, tr, lit, weight: staticText.length });
  }

  // ── Particules coréennes ───────────────────────────────────
  // Dernière syllabe avec consonne finale (받침) ? Chiffres lus en sino-coréen.
  const DIGIT_FINAL = { 0: 1, 1: 1, 2: 0, 3: 1, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1, 9: 0 };
  function finalInfo(word) {
    const w = word.replace(/[\s)\]'"!.,:%]+$/, '');
    const c = w.charCodeAt(w.length - 1);
    if (c >= 0xAC00 && c <= 0xD7A3) {
      const jong = (c - 0xAC00) % 28;
      return { batchim: jong !== 0, rieul: jong === 8 };
    }
    const ch = w[w.length - 1];
    if (ch >= '0' && ch <= '9') return { batchim: !!DIGIT_FINAL[ch], rieul: '178'.includes(ch) };
    return { batchim: false, rieul: false };
  }
  const JOSA = {
    '이': ['이', '가'], '가': ['이', '가'],
    '을': ['을', '를'], '를': ['을', '를'],
    '은': ['은', '는'], '는': ['은', '는'],
    '과': ['과', '와'], '와': ['과', '와'],
    '아': ['아', '야'], '야': ['아', '야'],
  };
  function josa(value, p) {
    const f = finalInfo(value);
    if (p === '로' || p === '으로') return value + (f.batchim && !f.rieul ? '으로' : '로');
    const pair = JOSA[p];
    return pair ? value + (f.batchim ? pair[0] : pair[1]) : value + p;
  }

  // ── Traduction d'un texte ───────────────────────────────────
  const memo = new Map();
  function translateCore(core, depth) {
    const ex = exact.get(core);
    if (ex !== undefined) return ex;
    if (depth > 3) return core;
    for (const p of patterns) {
      if (p.lit && !core.includes(p.lit)) continue;
      const m = p.re.exec(core);
      if (!m) continue;
      const vals = {};
      p.idx.forEach((n, i) => { vals[n] = translatePiece(m[i + 1], depth + 1); });
      return p.tr.replace(/\{(\d+)(?:\|([^}]+))?\}/g, (_, n, part) => {
        const v = vals[n] ?? '';
        return part ? josa(v, part) : v;
      });
    }
    // Textes assemblés « a · b · c » (méta des sorts, infobulles) : chaque partie séparément
    if (core.includes(' · ')) {
      const parts = core.split(' · ');
      const out = parts.map(p => translateCore(p, depth + 1));
      if (out.some((t, i) => t !== parts[i])) return out.join(' · ');
    }
    // Libellé suivi de deux-points (« Armure % : », « Passif : »)
    const colon = /^(.+?)\s?:$/.exec(core);
    if (colon) {
      const t = translateCore(colon[1], depth + 1);
      if (t !== colon[1]) return t + ' :';
    }
    return core;
  }
  function tr(s, depth = 0) {
    if (typeof s !== 'string' || !HAS_LETTER.test(s)) return s;
    const core = norm(s);
    let out = memo.get(core);
    if (out === undefined) {
      out = translateCore(core, depth);
      if (memo.size > 20000) memo.clear();
      memo.set(core, out);
    }
    if (out === core) return s;
    const lead = s.match(/^[\s ]*/)[0], trail = s.match(/[\s ]*$/)[0];
    return lead + out + trail;
  }
  // Valeur capturée dans un gabarit : texte entier, sinon chaque segment d'une liste « a, b » ou
  // « (a) » (ex. « (CRITIQUE, Lame Bleue) »).
  function translatePiece(v, depth) {
    if (!v || !HAS_LETTER.test(v)) return v;
    const t = tr(v, depth);
    if (t !== v) return t;
    return v.replace(/[^(),[\]]+/g, seg => {
      const k = norm(seg);
      if (!k || !HAS_LETTER.test(k)) return seg;
      const e = translateCore(k, depth + 1);
      return e !== k ? seg.replace(k, e) : seg;
    });
  }
  I18N.t = tr;

  // ── Données de jeu (avant toute partie) ─────────────────────
  function applyData(d) {
    if (!d) return;
    const rename = (obj, name) => {
      if (!name || !obj.name || obj.name === name) return;
      addExact(obj.name, name);     // l'ancien nom reste reconnu (journal d'un hôte en français)
      obj.name = name;
    };
    const doSpell = s => {
      const t = d.spells && d.spells[s.id];
      if (!t) return;
      rename(s, t[0]);
      if (t[1] && s.description) s.description = t[1];
    };
    if (typeof HERO_TYPES !== 'undefined') {
      Object.entries(HERO_TYPES).forEach(([id, h]) => {
        const name = (d.heroes && d.heroes[id]) || (d.genericName && d.genericName(h));
        rename(h, name);
        if (h.passiveDescription && d.heroPassives && d.heroPassives[id]) h.passiveDescription = d.heroPassives[id];
        (h.spells || []).forEach(doSpell);
      });
    }
    if (typeof ROLE_BASES !== 'undefined') Object.values(ROLE_BASES).forEach(b => (b.spells || []).forEach(doSpell));
    if (typeof EQUIPMENT !== 'undefined') {
      Object.entries(EQUIPMENT).forEach(([id, it]) => {
        const t = d.items && d.items[id];
        if (!t) return;
        rename(it, t[0]);
        if (t[1] && it.passive) it.passive = t[1];
        if (t[2] && it.roleRestrictionNote) it.roleRestrictionNote = t[2];
      });
    }
    if (typeof RUNES !== 'undefined') {
      Object.entries(RUNES).forEach(([id, r]) => {
        const t = d.runes && d.runes[id];
        if (!t) return;
        rename(r, t[0]);
        if (t[1] && r.desc) r.desc = t[1];
      });
    }
  }

  // ── Chargement du pack ──────────────────────────────────────
  Object.entries(pack.exact || {}).forEach(([fr, t]) => addExact(fr, t));
  (pack.patterns || []).forEach(([fr, t]) => addPattern(fr, t));
  patterns.sort((a, b) => b.weight - a.weight);
  applyData(pack.data);

  // ── Application au DOM ──────────────────────────────────────
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS', 'NOSCRIPT']);
  const ATTRS = ['title', 'placeholder', 'alt'];
  const skipped = el => !!(el && el.closest && el.closest('[data-i18n-skip]'));

  function translateText(node) {
    const v = node.nodeValue;
    if (!v || !HAS_LETTER.test(v)) return;
    const p = node.parentElement;
    if (p && (SKIP_TAGS.has(p.tagName) || skipped(p))) return;
    const t = tr(v);
    if (t !== v) node.nodeValue = t;
  }
  function translateAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v && HAS_LETTER.test(v)) {
        const t = tr(v);
        if (t !== v) el.setAttribute(a, t);
      }
    }
  }
  function translateTree(root) {
    if (root.nodeType === Node.TEXT_NODE) { translateText(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.has(root.tagName) || skipped(root)) return;
    translateAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: n => (n.nodeType === Node.ELEMENT_NODE && (SKIP_TAGS.has(n.tagName) || n.hasAttribute('data-i18n-skip')))
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === Node.TEXT_NODE) translateText(n);
      else translateAttrs(n);
    }
  }

  // Blocs entiers remplacés (textes longs à la mise en forme riche : règles du jeu...)
  Object.entries(pack.html || {}).forEach(([id, html]) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  });
  if (pack.title) document.title = pack.title;

  buildLangSwitch();
  translateTree(document.body);

  const observer = new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === 'childList') m.addedNodes.forEach(translateTree);
      else if (m.type === 'characterData') translateText(m.target);
      else if (m.type === 'attributes') translateAttrs(m.target);
    }
  });
  observer.observe(document.body, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ATTRS,
  });

  // Boîtes de dialogue natives
  const _alert = window.alert.bind(window), _confirm = window.confirm.bind(window);
  window.alert   = msg => _alert(tr(String(msg)));
  window.confirm = msg => _confirm(tr(String(msg)));
})();
