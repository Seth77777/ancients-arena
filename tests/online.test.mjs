// ============================================================
// Test du mode en ligne (deux navigateurs headless : hôte + invité).
// Régression : un tour qui se termine au chrono chez l'hôte doit être envoyé à l'invité
// (avant : l'invité restait bloqué sur l'ancien tour et ne voyait jamais le sien).
// Ignoré si aucun Chrome/Edge n'est installé.
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from './helpers.mjs';

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const browserPath = BROWSERS.find(p => fs.existsSync(p));
const wait = ms => new Promise(r => setTimeout(r, ms));

async function waitFor(page, fn, arg, what, ms = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await page.evaluate(fn, arg)) return;
    await wait(100);
  }
  throw new Error('délai dépassé : ' + what);
}

test('en ligne : une fin de tour au chrono est synchronisée chez l\'invité', { skip: !browserPath && 'aucun navigateur trouvé', timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer-core');
  const PORT = 39172;
  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT }, stdio: 'pipe' });
  let browser;
  try {
    await new Promise((res, rej) => {
      srv.stdout.on('data', d => { if (String(d).includes('en ligne')) res(); });
      srv.on('exit', c => rej(new Error('serveur arrêté, code ' + c)));
      setTimeout(() => rej(new Error('timeout serveur')), 15000);
    });
    browser = await puppeteer.launch({ executablePath: browserPath, headless: true, args: ['--no-sandbox'] });
    const errors = [];
    const open = async () => {
      const ctx = await browser.createBrowserContext();   // localStorage séparé
      const p = await ctx.newPage();
      await p.setViewport({ width: 1600, height: 1000 });
      p.on('pageerror', e => errors.push('pageerror: ' + e.message));
      await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0' });
      return p;
    };
    const host = await open(), guest = await open();

    // ── Salle ──
    await host.click('#btn-menu-online');
    await waitFor(host, () => !!window.OnlineMode.socket?.connected, null, 'hôte connecté');
    await host.click('#btn-create-room');
    await waitFor(host, () => !!window.OnlineMode.roomCode, null, 'code de salle');
    const code = await host.evaluate(() => window.OnlineMode.roomCode);
    await guest.click('#btn-menu-online');
    await waitFor(guest, () => !!window.OnlineMode.socket?.connected, null, 'invité connecté');
    await guest.type('#join-code-input', code);
    await guest.click('#btn-join-room');
    await waitFor(host, () => document.getElementById('draft-screen').classList.contains('active'), null, 'draft hôte');
    await waitFor(guest, () => document.getElementById('draft-screen').classList.contains('active'), null, 'draft invité');

    // ── Draft : chaque joueur clique quand c'est à lui ──
    for (let guard = 0; guard < 40; guard++) {
      if (await host.evaluate(() => game.phase) !== 'draft') break;
      const cur = await host.evaluate(() => game.draftCurrentPlayer());
      const page = cur === 0 ? host : guest;
      // attendre que l'invité ait reçu le même état de draft que l'hôte
      const hostDraft = await host.evaluate(() => JSON.stringify(game.draft));
      await waitFor(guest, d => JSON.stringify(game.draft) === d, hostDraft, 'draft synchronisé', 30000);
      const dphase = await page.evaluate(() => game.draft.phase);
      const id = await page.evaluate(() => Object.keys(HERO_TYPES).find(id => !game._isUnavailable(id) && !/^(Solo|ROAM|Mage|DPT|Support) \d+$/.test(HERO_TYPES[id].name)));
      const before = await host.evaluate(() => JSON.stringify(game.draft));
      // clic dans la page (la grille peut être redessinée à l'arrivée d'un état)
      await page.evaluate(i => document.querySelector(`.pool-hero-card[data-type-id="${i}"]`).click(), id);
      if (dphase === 'pick') {
        await page.waitForSelector('#rune-modal-overlay .rune-card', { visible: true });
        await page.evaluate(() => {
          document.querySelector('#rune-modal-overlay .rune-card').click();
          document.getElementById('rune-modal-confirm').click();
        });
      }
      await waitFor(host, b => JSON.stringify(game.draft) !== b || game.phase !== 'draft', before, 'choix reçu par l\'hôte', 30000);
    }
    await waitFor(guest, () => game.phase === 'playing', null, 'partie lancée chez l\'invité');

    const sameTurn = () => Promise.all([host, guest].map(p => p.evaluate(() => game.currentHero?.instanceId)));

    // ── Tours au chrono : tour de l'hôte (J1), puis tour de l'invité (J2) ──
    for (const expectedOwner of [0, 1]) {
      const [h0] = await sameTurn();
      assert.equal(await host.evaluate(() => game.currentHero.playerIdx), expectedOwner);
      await host.evaluate(() => { game.timeLeft = 1; });   // le chrono de l'hôte fait autorité
      await waitFor(host, h => game.currentHero?.instanceId !== h, h0, 'fin de tour au chrono (hôte)', 15000);
      const hostNow = await host.evaluate(() => game.currentHero.instanceId);
      await waitFor(guest, h => game.currentHero?.instanceId === h, hostNow, 'nouvel état reçu par l\'invité', 15000);
      // la boutique ne s'ouvre que chez le joueur dont c'est le tour
      const owner = await host.evaluate(() => game.currentHero.playerIdx);
      const shop = p => p.evaluate(() => getComputedStyle(document.getElementById('shop-overlay')).display);
      assert.equal(await shop(owner === 0 ? host : guest), 'flex', 'boutique ouverte chez le joueur actif');
      assert.equal(await shop(owner === 0 ? guest : host), 'none', 'boutique fermée chez l\'autre joueur');
    }
    assert.deepEqual(errors, [], 'aucune erreur JavaScript');
  } finally {
    if (browser) await browser.close();
    srv.kill();
  }
});
