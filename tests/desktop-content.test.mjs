// Appli de bureau — mises à jour fichier par fichier (desktop/content.js) : seuls les fichiers
// modifiés / ajoutés sont téléchargés (contrôle du SHA git), les supprimés ne sont plus servis,
// un changement de « shell » demande l'installeur complet, les fichiers inutiles sont effacés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ContentUpdater, gitBlobSha } = require('../desktop/content.js');

const blob = s => { const b = Buffer.from(s); return { b, f: { sha: gitBlobSha(b), size: b.length } }; };
const A = blob('ancien'), B = blob('nouveau'), C = blob('ajouté'), KEEP = blob('inchangé');
const builtin = { version: '1.0.0', commit: 'a'.repeat(40), shell: 'S1',
  files: { 'index.html': A.f, 'style.css': KEEP.f, 'old.html': A.f } };

function serve(manifest, blobs, hits) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      if (req.url === '/manifest.json') return res.end(JSON.stringify(manifest));
      const p = req.url.split('/').slice(2).join('/');
      hits.push(p);
      if (blobs[p]) return res.end(blobs[p]);
      res.statusCode = 404; res.end();
    }).listen(0, () => resolve(srv));
  });
}

// Simule une requête Express sur le middleware → 'next' | { status } | { file }
function hit(cu, url) {
  return new Promise(resolve => {
    const res = { status(c) { resolve({ status: c }); return { end() {} }; }, sendFile(f) { resolve({ file: f }); } };
    cu.middleware()({ method: 'GET', path: url }, res, () => resolve('next'));
  });
}

test('git blob SHA identique à git (« hello\\n » → ce013625…)', () => {
  assert.equal(gitBlobSha(Buffer.from('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('mise à jour fichier par fichier : téléchargement minimal, suppression, nettoyage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aa-content-'));
  const next = { version: '1.0.1', commit: 'b'.repeat(40), shell: 'S1',
    files: { 'index.html': B.f, 'style.css': KEEP.f, 'img/new.html': C.f } };   // old.html supprimé
  const hits = [];
  const srv = await serve(next, { 'index.html': B.b, 'img/new.html': C.b }, hits);
  const base = `http://localhost:${srv.address().port}`;
  try {
    const cu = new ContentUpdater({ builtin, dataDir: dir, manifestUrl: base + '/manifest.json', rawBase: base });
    assert.equal(await hit(cu, '/index.html'), 'next', 'avant mise à jour : fichiers de l\'installeur');

    const c = await cu.check();
    assert.deepEqual(c, { kind: 'content', version: '1.0.1', files: 2, bytes: B.f.size + C.f.size });
    await cu.download();
    assert.deepEqual(hits.sort(), ['img/new.html', 'index.html'], 'style.css inchangé : pas téléchargé');
    assert.equal(await hit(cu, '/index.html'), 'next', 'rien ne change avant « Appliquer »');

    cu.apply();
    const idx = await hit(cu, '/');
    assert.equal(fs.readFileSync(idx.file, 'utf8'), 'nouveau');
    assert.equal(fs.readFileSync((await hit(cu, '/img/new.html')).file, 'utf8'), 'ajouté');
    assert.equal(await hit(cu, '/style.css'), 'next');
    assert.deepEqual(await hit(cu, '/old.html'), { status: 404 });
    assert.equal(await hit(cu, '/socket.io/socket.io.js'), 'next', 'hors du jeu : serveur normal');

    // Relancement : la version téléchargée reste active, plus rien à télécharger
    const cu2 = new ContentUpdater({ builtin, dataDir: dir, manifestUrl: base + '/manifest.json', rawBase: base });
    assert.equal(cu2.version, '1.0.1');
    assert.deepEqual(await cu2.check(), { kind: 'none' });

    // Version suivante qui revient à l'index d'origine : le fichier téléchargé devenu inutile est effacé
    next.commit = 'c'.repeat(40); next.version = '1.0.2'; next.files['index.html'] = A.f;
    assert.equal((await cu2.check()).files, 0);
    await cu2.download();
    cu2.apply();
    assert.equal(await hit(cu2, '/index.html'), 'next');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'objects')), [C.f.sha + '.html']);
  } finally {
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('« shell » différent → installeur complet ; fichier corrompu refusé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aa-content-'));
  const m = { version: '2.0.0', commit: 'd'.repeat(40), shell: 'S2', files: builtin.files };
  const hits = [];
  const srv = await serve(m, {}, hits);
  const base = `http://localhost:${srv.address().port}`;
  try {
    const cu = new ContentUpdater({ builtin, dataDir: dir, manifestUrl: base + '/manifest.json', rawBase: base });
    assert.deepEqual(await cu.check(), { kind: 'shell', version: '2.0.0' });

    m.shell = 'S1'; m.files = { ...builtin.files, 'index.html': B.f };
    const srv2 = await serve(m, { 'index.html': Buffer.from('pas le bon contenu') }, hits);
    const base2 = `http://localhost:${srv2.address().port}`;
    const cu2 = new ContentUpdater({ builtin, dataDir: dir, manifestUrl: base2 + '/manifest.json', rawBase: base2 });
    await cu2.check();
    await assert.rejects(cu2.download(), /contenu inattendu/);
    srv2.close();
  } finally {
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
