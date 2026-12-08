// ============================================================
// MISES À JOUR DU JEU FICHIER PAR FICHIER (appli de bureau)
// L'installeur contient le jeu d'un commit + son manifeste (desktop/game-manifest.json, voir
// tools/game-manifest.mjs). À l'ouverture, l'appli lit le manifeste de la dernière release
// GitHub (game-manifest.json) :
//   - empreinte « shell » différente (serveur, Electron…) → mise à jour complète (installeur) ;
//   - sinon, ne télécharge QUE les fichiers modifiés ou nouveaux, depuis
//     raw.githubusercontent.com/<dépôt>/<commit>/<chemin> (contrôlés par leur SHA git), rangés dans
//     %APPDATA%\Ancients Arena\game\objects\<sha>.<ext> ; les fichiers supprimés ne sont plus servis.
// Le serveur intégré sert alors chaque fichier dans sa version à jour (middleware()), le reste
// depuis l'installeur. Rien n'est remplacé pendant une partie : la nouvelle version s'applique au
// clic sur « Appliquer » (rechargement de la page).
// ============================================================
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');

const CONCURRENCY = 6;

// Identifiant git d'un fichier : SHA-1 de « blob <taille>\0<contenu> »
function gitBlobSha(buf) {
  return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

function writeJsonAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

class ContentUpdater {
  /**
   * @param {object} o
   * @param {object|null} o.builtin   manifeste du jeu fourni dans l'installeur
   * @param {string} o.dataDir        dossier des fichiers téléchargés
   * @param {string} o.manifestUrl    manifeste de la dernière release
   * @param {string} o.rawBase        https://raw.githubusercontent.com/<owner>/<repo>
   */
  constructor({ builtin, dataDir, manifestUrl, rawBase }) {
    this.builtin = builtin && builtin.files ? builtin : null;
    this.dir = dataDir;
    this.objects = path.join(dataDir, 'objects');
    this.manifestUrl = manifestUrl;
    this.rawBase = rawBase;
    this.pending = null;   // { manifest, needed: [[chemin, {sha,size}]], bytes }
    this.active = this.builtin;
    const saved = readJson(path.join(dataDir, 'manifest.json'));
    if (this.builtin && saved?.files && saved.shell === this.builtin.shell) this.active = saved;
    else if (saved) this._clear();   // appli réinstallée (autre « shell ») : anciens fichiers inutiles
  }

  get version() { return this.active?.version || null; }

  _objPath(sha, p) { return path.join(this.objects, sha + path.extname(p).toLowerCase()); }

  _clear() {
    try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch (e) { /* tant pis */ }
  }

  // Express : sert la version active des fichiers du jeu ; le reste passe au serveur normal
  middleware() {
    return (req, res, next) => {
      if (!this.builtin || this.active === this.builtin || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
      let p;
      try { p = decodeURIComponent(req.path).replace(/^\/+/, ''); } catch (e) { return next(); }
      if (p === '') p = 'index.html';
      const a = this.active.files[p], b = this.builtin.files[p];
      if (!a) return b ? res.status(404).end() : next();   // supprimé dans la version active
      if (b && b.sha === a.sha) return next();             // inchangé : fichier de l'installeur
      const obj = this._objPath(a.sha, p);
      if (!fs.existsSync(obj)) return next();
      res.sendFile(obj);
    };
  }

  // → { kind: 'none' } | { kind: 'shell' } | { kind: 'content', version, files, bytes } ; null si inconnu
  async check() {
    if (!this.builtin) return null;
    const r = await fetch(this.manifestUrl, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;   // release sans manifeste (anciennes versions)
    const m = await r.json();
    if (!m?.files || !m.commit) return null;
    if (m.shell !== this.builtin.shell) return { kind: 'shell', version: m.version };
    if (m.commit === this.active.commit) return { kind: 'none' };
    const needed = Object.entries(m.files).filter(([p, f]) =>
      this.builtin.files[p]?.sha !== f.sha && !fs.existsSync(this._objPath(f.sha, p)));
    const bytes = needed.reduce((s, [, f]) => s + f.size, 0);
    this.pending = { manifest: m, needed, bytes };
    return { kind: 'content', version: m.version, files: needed.length, bytes };
  }

  // Télécharge les fichiers manquants (contrôle SHA) ; onProgress(pourcentage)
  async download(onProgress = () => {}) {
    const { manifest, needed, bytes } = this.pending;
    fs.mkdirSync(this.objects, { recursive: true });
    let done = 0, i = 0;
    const worker = async () => {
      while (i < needed.length) {
        const [p, f] = needed[i++];
        const url = `${this.rawBase}/${manifest.commit}/${p.split('/').map(encodeURIComponent).join('/')}`;
        let buf = null;
        for (let attempt = 0; attempt < 3 && !buf; attempt++) {
          try {
            const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const b = Buffer.from(await r.arrayBuffer());
            if (gitBlobSha(b) !== f.sha) throw new Error('contenu inattendu');
            buf = b;
          } catch (e) { if (attempt === 2) throw new Error(`${p} : ${e.message}`); }
        }
        const obj = this._objPath(f.sha, p);
        fs.writeFileSync(obj + '.tmp', buf);
        fs.renameSync(obj + '.tmp', obj);
        done += f.size;
        onProgress(bytes ? Math.round(done * 100 / bytes) : 100);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, needed.length) }, worker));
    onProgress(100);
  }

  // Bascule sur la nouvelle version et efface les fichiers devenus inutiles
  apply() {
    const m = this.pending.manifest;
    fs.mkdirSync(this.dir, { recursive: true });
    writeJsonAtomic(path.join(this.dir, 'manifest.json'), m);
    this.active = m;
    this.pending = null;
    const keep = new Set(Object.entries(m.files).filter(([p, f]) => this.builtin.files[p]?.sha !== f.sha)
      .map(([p, f]) => path.basename(this._objPath(f.sha, p))));
    for (const name of fs.existsSync(this.objects) ? fs.readdirSync(this.objects) : []) {
      if (!keep.has(name)) { try { fs.unlinkSync(path.join(this.objects, name)); } catch (e) { /* utilisé */ } }
    }
  }
}

module.exports = { ContentUpdater, gitBlobSha };
