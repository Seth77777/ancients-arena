// ============================================================
// Publie l'installeur sur GitHub Releases (dernière étape de `npm run release`).
// Crée la release vX.Y.Z (tag posé sur main par GitHub s'il n'existe pas), publique, puis envoie
// les fichiers de dist/ : l'installeur, son .blockmap et latest.yml (lu par electron-updater).
// Jeton : variable d'environnement GH_TOKEN (sinon celle de l'utilisateur Windows).
// Dépôt et version lus dans package.json (build.publish, version).
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const { owner, repo } = pkg.build.publish[0];
const version = pkg.version;
const tag = `v${version}`;
const dist = path.join(ROOT, 'dist');

let token = process.env.GH_TOKEN;
if (!token && process.platform === 'win32') {
  try {
    token = execSync('powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable(\'GH_TOKEN\',\'User\')"').toString().trim();
  } catch (e) { /* pas de jeton */ }
}
if (!token) { console.error('GH_TOKEN absent : impossible de publier.'); process.exit(1); }

// Mises à jour fichier par fichier : l'appli télécharge les fichiers sur GitHub au commit du
// manifeste → ce commit doit être poussé, et l'installeur construit à partir de lui
const manifestFile = path.join(ROOT, 'desktop', 'game-manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const head = execSync('git rev-parse HEAD', { cwd: ROOT }).toString().trim();
if (manifest.commit !== head || manifest.version !== version) {
  console.error('desktop/game-manifest.json ne correspond pas au dernier commit : relance `npm run release`.'); process.exit(1);
}
execSync('git fetch origin --quiet', { cwd: ROOT });
if (!execSync('git branch -r --contains HEAD', { cwd: ROOT }).toString().includes('origin/')) {
  console.error('Le dernier commit n\'est pas poussé sur GitHub : `git push` avant de publier.'); process.exit(1);
}
fs.copyFileSync(manifestFile, path.join(dist, 'game-manifest.json'));

const H = { Authorization: `Bearer ${token}`, 'User-Agent': 'ancients-arena-release', Accept: 'application/vnd.github+json' };
const api = `https://api.github.com/repos/${owner}/${repo}`;
const files = [`Ancients-Arena-Setup-${version}.exe`, `Ancients-Arena-Setup-${version}.exe.blockmap`, 'latest.yml', 'game-manifest.json'];
for (const f of files) if (!fs.existsSync(path.join(dist, f))) { console.error(`Fichier manquant : dist/${f}`); process.exit(1); }

let res = await fetch(`${api}/releases/tags/${tag}`, { headers: H });
if (res.status === 404) {
  res = await fetch(`${api}/releases`, { method: 'POST', headers: H, body: JSON.stringify({
    tag_name: tag, target_commitish: 'main', name: `Ancients Arena ${version}`, draft: false, prerelease: false,
    body: `Installeur Windows : télécharge **Ancients-Arena-Setup-${version}.exe** ci-dessous et lance-le.\n\n`
        + 'Si Windows affiche « Windows a protégé votre ordinateur » : « Informations complémentaires » → « Exécuter quand même ».\n\n'
        + 'Déjà installé ? L\'appli propose la mise à jour toute seule à son ouverture.',
  }) });
}
const rel = await res.json();
if (!rel.upload_url) { console.error('Release impossible :', JSON.stringify(rel)); process.exit(1); }
console.log(`Release : ${rel.html_url}`);

const existing = new Map((rel.assets || []).map(a => [a.name, a]));
for (const f of files) {
  const buf = fs.readFileSync(path.join(dist, f));
  const old = existing.get(f);
  if (old) {
    if (old.size === buf.length && !/\.(yml|json)$/.test(f)) { console.log(`  déjà en ligne : ${f}`); continue; }
    await fetch(`${api}/releases/assets/${old.id}`, { method: 'DELETE', headers: H });   // remplacé
  }
  const up = rel.upload_url.replace(/\{.*\}$/, '') + `?name=${encodeURIComponent(f)}`;
  const r = await fetch(up, { method: 'POST', headers: { ...H, 'Content-Type': 'application/octet-stream' }, body: buf });
  if (!r.ok) { console.error(`  échec ${f} : ${r.status} ${await r.text()}`); process.exit(1); }
  console.log(`  envoyé : ${f} (${(buf.length / 1e6).toFixed(1)} Mo)`);
}
