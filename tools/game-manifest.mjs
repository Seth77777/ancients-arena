// ============================================================
// MANIFESTE DU JEU — liste des fichiers du jeu (contenu) d'un commit, pour les mises à jour
// fichier par fichier de l'appli de bureau (desktop/content.js).
//   { version, commit, shell, files: { 'js/main.js': { sha, size }, ... } }
// - sha = identifiant git du fichier (blob SHA-1) : c'est exactement le contenu servi par
//   raw.githubusercontent.com/<dépôt>/<commit>/<chemin>, d'où l'appli télécharge les fichiers.
// - Contenu : pages HTML, style.css, js/, engine/, assets/, img/ (mis à jour sans réinstaller).
// - shell = empreinte de ce qui exige une réinstallation (server.js, server/, desktop/,
//   dépendances et config de build de package.json) : si elle change, l'appli fait une mise à
//   jour complète (installeur) au lieu d'une mise à jour fichier par fichier.
// CLI : node tools/game-manifest.mjs [--strict]  → écrit desktop/game-manifest.json pour HEAD
//   (--strict : refuse si des fichiers du jeu ne sont pas commités, pour `npm run release`).
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const isContent = p => /^(js|engine|assets|img)\//.test(p) || /^[^/]+\.html$/.test(p) || p === 'style.css';
export const isShell   = p => p === 'server.js' || /^(server|desktop)\//.test(p);
export const TRACKED_PATHS = ['server.js', 'server', 'desktop', 'js', 'engine', 'assets', 'img', 'style.css', '*.html', 'package.json'];

const git = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString();

export function buildManifest(ref = 'HEAD') {
  const commit = git('rev-parse', ref).trim();
  const pkg = JSON.parse(git('show', `${commit}:package.json`));
  const files = {};
  const shell = [JSON.stringify({ dependencies: pkg.dependencies, build: pkg.build })];
  // « <mode> blob <sha> <taille>\t<chemin> », séparés par \0 (-z : chemins non échappés)
  for (const entry of git('ls-tree', '-r', '-l', '-z', commit).split('\0')) {
    const m = entry.match(/^\d+ blob ([0-9a-f]{40}) +(\d+)\t(.+)$/);
    if (!m) continue;
    const [, sha, size, p] = m;
    if (isContent(p)) files[p] = { sha, size: Number(size) };
    else if (isShell(p)) shell.push(`${p} ${sha}`);
  }
  return {
    version: pkg.version, commit,
    shell: crypto.createHash('sha256').update(shell.sort().join('\n')).digest('hex'),
    files,
  };
}

export function dirtyFiles() {
  return git('status', '--porcelain', '--', ...TRACKED_PATHS).split('\n').filter(Boolean)
    .filter(l => !/desktop\/(bin|game-manifest\.json)/.test(l));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dirty = dirtyFiles();
  if (dirty.length) {
    const msg = `${dirty.length} fichier(s) du jeu non commité(s) :\n` + dirty.slice(0, 10).map(l => '  ' + l).join('\n');
    if (process.argv.includes('--strict')) {
      console.error(msg + '\nCommite et pousse avant de publier : l\'appli télécharge les fichiers depuis GitHub.');
      process.exit(1);
    }
    console.warn(msg + '\n(build local seulement : le manifeste décrit le dernier commit)');
  }
  const m = buildManifest('HEAD');
  const out = path.join(ROOT, 'desktop', 'game-manifest.json');
  fs.writeFileSync(out, JSON.stringify(m));
  console.log(`Manifeste ${m.version} (${m.commit.slice(0, 7)}) : ${Object.keys(m.files).length} fichiers → ${out}`);
}
