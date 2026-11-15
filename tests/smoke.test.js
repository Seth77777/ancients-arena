// ============================================================
// Test de fumée du serveur : démarre server.js, vérifie que la page et TOUS les scripts
// référencés par index.html (moteur compris) sont servis, et que les anciennes routes de
// l'IA supprimée ont bien disparu.
// ============================================================

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');

test('le serveur sert le jeu (moteur compris) et n\'expose plus les routes de l\'ancienne IA', async () => {
  const PORT = 39170;
  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT }, stdio: 'pipe' });
  try {
    await new Promise((res, rej) => {
      srv.stdout.on('data', d => { if (String(d).includes('en ligne')) res(); });
      srv.on('exit', c => rej(new Error('serveur arrêté, code ' + c)));
      setTimeout(() => rej(new Error('timeout démarrage serveur')), 15000); // large : machine chargée
    });
    const get = url => new Promise((res, rej) =>
      http.get(`http://localhost:${PORT}${url}`, r => { r.resume(); res({ status: r.statusCode, type: r.headers['content-type'] }); }).on('error', rej));

    assert.strictEqual((await get('/')).status, 200);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]).filter(s => !s.startsWith('/socket.io'));
    assert.ok(scripts.includes('engine/browser.js'));
    for (const s of scripts) {
      const r = await get('/' + s);
      assert.strictEqual(r.status, 200, s);
      assert.match(r.type, /javascript/, `${s} doit être servi en JavaScript (modules ES)`);
    }
    // Les modules importés par le pont navigateur doivent aussi être servis
    for (const f of ['index.js', 'game-state.js', 'actions.js', 'data/heroes.js']) {
      assert.strictEqual((await get('/engine/' + f)).status, 200, f);
    }
    for (const url of ['/simulations.html', '/api/simulations', '/api/nn/weights', '/js/bot.js']) {
      assert.strictEqual((await get(url)).status, 404, url);
    }
  } finally {
    srv.kill();
  }
});
