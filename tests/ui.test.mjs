// ============================================================
// Test de l'interface réelle (navigateur headless) : le jeu doit rester jouable en
// humain-vs-humain sur le moteur engine/ (module ES chargé par le navigateur).
// Draft complet au clic (bans, picks + rune), puis quelques tours : shop, déplacement, timer,
// fin de tour. Échoue sur toute erreur JavaScript de la page.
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

test('interface : draft + tours de jeu en humain-vs-humain, sans erreur JS', { skip: !browserPath && 'aucun navigateur trouvé', timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer-core');
  const PORT = 39171;
  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT }, stdio: 'pipe' });
  let browser;
  try {
    await new Promise((res, rej) => {
      srv.stdout.on('data', d => { if (String(d).includes('en ligne')) res(); });
      srv.on('exit', c => rej(new Error('serveur arrêté, code ' + c)));
      setTimeout(() => rej(new Error('timeout serveur')), 15000); // large : machine chargée
    });
    browser = await puppeteer.launch({ executablePath: browserPath, headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 1000 });
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    // Ressources introuvables : un script/module manquant casserait le jeu (erreur) ; une image
    // manquante est cosmétique et préexistante (signalée seulement).
    const missing = [];
    page.on('response', r => {
      if (r.status() < 400) return;
      const url = r.url(), type = r.request().resourceType();
      if (type === 'script' || type === 'document') errors.push(`${r.status()} ${url}`);
      else missing.push(`${r.status()} ${type} ${url.replace(/^https?:\/\/[^/]+/, '')}`);
    });
    page.on('console', m => {
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text());
    });
    process.on('exit', () => { if (missing.length) console.log('    ressources manquantes (non bloquant) :', [...new Set(missing)].join(', ')); });
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0' });

    // Le moteur est bien celui d'engine/ et l'UI y est branchée
    const boot = await page.evaluate(() => ({
      engine: typeof window.Engine === 'object', gs: typeof GameState, ui: !!game.ui, stats: game.stats === Stats,
      apiClone: typeof game.clone, noBot: typeof window.GameBot === 'undefined',
    }));
    assert.deepEqual(boot, { engine: true, gs: 'function', ui: true, stats: true, apiClone: 'function', noBot: true });

    // ── Draft local au clic ──
    await page.click('#btn-menu-draft');
    let cancelChecked = false;
    for (let guard = 0; guard < 40; guard++) {
      const st = await page.evaluate(() => ({ phase: game.phase, dphase: game.draft.phase }));
      if (st.phase !== 'draft') break;
      // premier héros disponible (non banni, non pris, rôle libre), kit personnalisé
      const id = await page.evaluate(() => Object.keys(HERO_TYPES).find(id => !game._isUnavailable(id) && !/^(Solo|ROAM|Mage|DPT|Support) \d+$/.test(HERO_TYPES[id].name)));
      await page.click(`.pool-hero-card[data-type-id="${id}"]`);
      if (st.dphase === 'pick' && !cancelChecked) {
        // la fenêtre des runes se ferme sans pick (Échap, bouton Annuler) ; le draft n'avance pas
        cancelChecked = true;
        const before = await page.evaluate(() => JSON.stringify(game.draft));
        for (const how of ['escape', 'cancel']) {
          await page.waitForSelector('#rune-modal-overlay .rune-card', { visible: true });
          await page.click('#rune-modal-overlay .rune-card');
          if (how === 'escape') await page.keyboard.press('Escape'); else await page.click('#rune-modal-cancel');
          await page.waitForSelector('#rune-modal-overlay .rune-card', { hidden: true });
          assert.equal(await page.evaluate(() => JSON.stringify(game.draft)), before, `aucun pick après ${how}`);
          await page.click(`.pool-hero-card[data-type-id="${id}"]`);
        }
      }
      if (st.dphase === 'pick') {
        await page.waitForSelector('#rune-modal-overlay .rune-card', { visible: true });
        await page.click('#rune-modal-overlay .rune-card');
        await page.click('#rune-modal-confirm');
      }
    }
    assert.equal(await page.evaluate(() => game.phase), 'playing');
    assert.ok(await page.evaluate(() => document.getElementById('game-screen').classList.contains('active')), 'écran de jeu affiché');

    // ── Quelques tours : achat, déplacement, fin de tour ──
    for (let t = 0; t < 6; t++) {
      const before = await page.evaluate(() => ({ hero: game.currentHero.instanceId, timer: !!game._timerHandle, shop: getComputedStyle(document.getElementById('shop-overlay')).display }));
      assert.ok(before.timer, 'le timer de tour tourne quand l\'UI est branchée');
      assert.equal(before.shop, 'flex', 'le shop s\'ouvre en début de tour');
      // achat du premier objet abordable via la vraie grille du shop
      const bought = await page.evaluate(() => {
        const card = [...document.querySelectorAll('#shop-grid .shop-item-card')].find(c => !c.classList.contains('shop-unaffordable'));
        if (!card) return null;
        const n = game.currentHero.items.length;
        card.click();
        return game.currentHero.items.length > n || null;
      });
      if (t === 0) assert.ok(bought, 'achat au clic dans le shop');
      // (un achat referme le shop, comme dans le jeu d'origine)
      if (await page.evaluate(() => getComputedStyle(document.getElementById('shop-overlay')).display !== 'none')) {
        await page.click('#shop-close-btn');
      }
      // déplacement : bouton puis clic sur une case atteignable du canvas
      await page.click('#btn-move');
      const moved = await page.evaluate(() => {
        const cells = game.getReachableCells();
        if (!cells.length) return 'none';
        const c = cells[0], cv = document.getElementById('game-canvas'), r = cv.getBoundingClientRect();
        const sx = r.width / cv.width, sy = r.height / cv.height;
        return { x: r.left + (c.x + 0.5) * CELL_SIZE * sx, y: r.top + (c.y + 0.5) * CELL_SIZE * sy, cell: c };
      });
      if (moved !== 'none') {
        await page.mouse.click(moved.x, moved.y);
        const pos = await page.evaluate(() => game.currentHero.position);
        assert.deepEqual(pos, moved.cell, 'déplacement au clic sur le canvas');
      }
      await page.click('#btn-end-turn');
      const after = await page.evaluate(() => game.currentHero?.instanceId);
      assert.notEqual(after, before.hero, 'fin de tour → héros suivant');
    }
    assert.deepEqual(errors, [], 'aucune erreur JavaScript dans la page');
  } finally {
    if (browser) await browser.close();
    srv.kill();
  }
});
