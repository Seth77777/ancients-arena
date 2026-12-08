// ============================================================
// APPLI DE BUREAU (Electron) — Ancients Arena.exe
// - Le serveur du jeu (server.js) tourne DANS l'appli ; la fenêtre ouvre directement le menu
//   principal du jeu (http://localhost:PORT), la même page web que dans un navigateur.
// - « Jouer en ligne » (js/desktop.js) : Héberger une partie (lien Internet Cloudflare via
//   cloudflared.exe fourni dans l'installeur + adresses réseau local / Hamachi) ou Rejoindre un
//   ami (la fenêtre charge le serveur de l'ami ; « Quitter ce serveur » ramène au sien).
// - Mises à jour : electron-updater lit la dernière « release » GitHub au lancement ; bandeau dans
//   le jeu → Télécharger → Redémarrer et installer (installeur NSIS, voir package.json « build »).
// - Classement local : fichier league.json dans le dossier de l'appli (%APPDATA%\Ancients Arena).
// ============================================================
const { app, BrowserWindow, ipcMain, Menu, shell, clipboard, dialog } = require('electron');
const path = require('path');
const fs   = require('fs');
const config = require('./config');

// Une seule fenêtre de l'appli à la fois
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// Avant de charger le serveur : classement dans le dossier de l'utilisateur, jamais une base distante
process.env.LEAGUE_FILE ??= path.join(app.getPath('userData'), 'league.json');
delete process.env.DATABASE_URL;
const { startServer, lanAddresses } = require('../server');
const { startTunnel } = require('../server/tunnel');
const { ContentUpdater } = require('./content');

let win = null;

// ── Serveur intégré (démarré une fois, toutes les interfaces pour le réseau local / Hamachi) ──
let srv = null;          // { port, stop() }
let ownOrigin = null;    // http://localhost:PORT

// ── Hébergement : lien Internet Cloudflare + adresses du PC ─
// host = { tunnelUrl, logs[], stop() } quand on héberge, sinon null
let host = null;

function cloudflaredPath() {
  const p = app.isPackaged ? path.join(process.resourcesPath, 'cloudflared.exe')
                           : path.join(__dirname, 'bin', 'cloudflared.exe');
  return fs.existsSync(p) ? p : 'cloudflared';   // sinon celui du PATH (winget)
}

function hostInfo() {
  return host ? { active: true, tunnelUrl: host.tunnelUrl, logs: host.logs.slice(-4), port: srv.port,
                  addresses: lanAddresses() } : { active: false };
}

function sendHost() { win?.webContents.send('aa:host', hostInfo()); }

function startHosting() {
  if (host) return;
  host = { tunnelUrl: null, logs: [] };
  const h = host;
  const t = startTunnel(srv.port, {
    exe: cloudflaredPath(),
    onUrl: url => { h.tunnelUrl = url; sendHost(); },
    onLog: msg => { h.logs.push(msg); sendHost(); },
  });
  h.stop = t.stop;
}

function stopHosting() {
  if (!host) return;
  host.stop();
  host = null;
}

// ── Mises à jour (GitHub Releases) ──────────────────────────
// 1. Fichier par fichier (desktop/content.js) : seuls les fichiers du jeu modifiés sont téléchargés.
// 2. Complète (electron-updater, installeur) : seulement si le serveur / l'appli elle-même ont changé.
// updateState.kind : 'content' | 'shell'
const PUBLISH = config.GITHUB;
const builtinManifest = (() => { try { return require('./game-manifest.json'); } catch (e) { return null; } })();
const content = new ContentUpdater({
  builtin: builtinManifest,
  dataDir: path.join(app.getPath('userData'), 'game'),
  manifestUrl: process.env.AA_MANIFEST_URL
    || `https://github.com/${PUBLISH.owner}/${PUBLISH.repo}/releases/latest/download/game-manifest.json`,
  rawBase: process.env.AA_RAW_BASE || `https://raw.githubusercontent.com/${PUBLISH.owner}/${PUBLISH.repo}`,
});
// En développement (npm run app), pas de mise à jour, sauf AA_CONTENT_TEST=1 (essai du fichier par fichier)
const UPDATES_ON = app.isPackaged || process.env.AA_CONTENT_TEST === '1';

let updateState = { state: UPDATES_ON ? 'checking' : 'dev' };
let autoUpdater = null;

function setUpdate(s) { updateState = s; win?.webContents.send('aa:update', s); }

async function initUpdater() {
  if (!UPDATES_ON) return;
  let c = null;
  try { c = await content.check(); } catch (e) { c = null; }
  if (c?.kind === 'none') { setUpdate({ state: 'none' }); return; }
  if (c?.kind === 'content') {
    setUpdate({ state: 'available', kind: 'content', version: c.version, files: c.files, bytes: c.bytes });
    return;
  }
  // Serveur / appli changés, ou release sans manifeste : mise à jour complète
  if (app.isPackaged) initShellUpdater();
}

async function downloadContent() {
  const version = updateState.version;
  try {
    await content.download(percent => setUpdate({ state: 'progress', kind: 'content', version, percent }));
    setUpdate({ state: 'ready', kind: 'content', version });
  } catch (e) {
    setUpdate({ state: 'error', kind: 'content', message: e.message });
  }
}

function applyContent() {
  content.apply();
  setUpdate({ state: 'none' });
  if (isOwnPage()) win.webContents.reloadIgnoringCache();
}

function initShellUpdater() {
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', i => setUpdate({ state: 'available', kind: 'shell', version: i.version }));
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'none' }));
  autoUpdater.on('download-progress', p => setUpdate({ state: 'progress', kind: 'shell', version: updateState.version,
                                                        percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', i => setUpdate({ state: 'ready', kind: 'shell', version: i.version }));
  autoUpdater.on('error', e => setUpdate({ state: 'error', kind: 'shell', message: String(e?.message || e).split('\n')[0] }));
  autoUpdater.checkForUpdates().catch(() => {});
}

// ── Navigation ──────────────────────────────────────────────
// Retour au menu principal de son propre serveur ; params : { desktopError, desktopOnline }
function goHome(params = {}) {
  const q = new URLSearchParams(params).toString();
  win.loadURL(ownOrigin + '/' + (q ? '?' + q : ''));
}

const isOwnPage = () => { try { return new URL(win.webContents.getURL()).origin === ownOrigin; } catch (e) { return false; } };

// Adresse tapée par un joueur → URL : « abc.trycloudflare.com », « 25.1.2.3:3000 », « http://… »
function normalizeAddress(text) {
  let s = String(text || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) {
    const isLocal = /^(\d{1,3}(\.\d{1,3}){3}|localhost)(:\d+)?(\/|$)/i.test(s);
    s = (isLocal ? 'http://' : 'https://') + s;
    if (isLocal && !/:\d+/.test(s.replace(/^https?:\/\//, ''))) s = s.replace(/\/?$/, `:${config.DEFAULT_PORT}`);
  }
  try { return new URL(s).origin; } catch (e) { return null; }
}

async function reachable(url) {
  try {
    const r = await fetch(url + '/index.html', { signal: AbortSignal.timeout(10000) });
    return r.ok;
  } catch (e) { return false; }
}

// ── IPC (voir preload.js : les pages d'un ami n'ont que info / leave / mises à jour) ──
const fromOwn = e => { try { return new URL(e.senderFrame.url).origin === ownOrigin; } catch (err) { return false; } };

ipcMain.on('aa:own-origin', e => { e.returnValue = ownOrigin; });
ipcMain.handle('aa:info', e => ({
  version: app.getVersion(), own: fromOwn(e), server: fromOwn(e) ? null : new URL(e.senderFrame.url).origin,
  host: hostInfo(), update: updateState,
}));
ipcMain.handle('aa:host', e => { if (fromOwn(e)) startHosting(); return hostInfo(); });
ipcMain.handle('aa:stop-host', e => { if (fromOwn(e)) stopHosting(); return hostInfo(); });
ipcMain.handle('aa:copy', (e, text) => { if (fromOwn(e)) clipboard.writeText(String(text)); });
ipcMain.handle('aa:join', async (e, address) => {
  if (!fromOwn(e)) return { error: 'Interdit.' };
  const url = normalizeAddress(address);
  if (!url) return { error: 'Adresse invalide.' };
  if (url === ownOrigin) return { error: 'C\'est ton propre serveur.' };
  if (!(await reachable(url))) return { error: `Impossible de joindre ${url}. Vérifie l'adresse et que ton ami héberge toujours.` };
  win.loadURL(url + '/?desktopOnline=1');
  return { ok: true };
});
ipcMain.handle('aa:leave', () => goHome({ desktopOnline: 1 }));
ipcMain.handle('aa:update-download', () => {
  if (updateState.kind === 'content') { if (updateState.state === 'available') downloadContent(); }
  else autoUpdater?.downloadUpdate().catch(() => {});
});
ipcMain.handle('aa:update-install', () => {
  if (updateState.kind === 'content') { if (updateState.state === 'ready') applyContent(); }
  else autoUpdater?.quitAndInstall(false, true);
});

// ── Fenêtre ─────────────────────────────────────────────────
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Ancients Arena', submenu: [
      { label: 'Menu principal (mon serveur)', accelerator: 'CmdOrCtrl+M', click: () => goHome() },
      { type: 'separator' },
      { role: 'reload', label: 'Recharger la page' },
      { role: 'togglefullscreen', label: 'Plein écran' },
      { type: 'separator' },
      { role: 'quit', label: 'Quitter' },
    ] },
    { label: 'Affichage', submenu: [
      { role: 'zoomIn', label: 'Zoom +' }, { role: 'zoomOut', label: 'Zoom −' },
      { role: 'resetZoom', label: 'Zoom normal' },
      { type: 'separator' },
      { role: 'toggleDevTools', label: 'Outils de développement' },
    ] },
  ]));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 950, minWidth: 1100, minHeight: 700,
    backgroundColor: '#0d1117', title: 'Ancients Arena',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.maximize();

  // Liens « nouvel onglet » : même site → fenêtre de l'appli (notes de patch) ; sinon navigateur
  win.webContents.setWindowOpenHandler(({ url }) => {
    try { if (new URL(url).origin === new URL(win.webContents.getURL()).origin) return { action: 'allow' }; } catch (e) { /* url invalide */ }
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Serveur d'un ami injoignable (ami parti, coupure) → retour à son menu avec le message
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return;
    let origin = null; try { origin = new URL(url).origin; } catch (err) { /* url invalide */ }
    if (origin !== ownOrigin) goHome({ desktopOnline: 1, desktopError: `Connexion impossible au serveur ${origin || url} (${desc}).` });
  });

  goHome();
  win.webContents.once('did-finish-load', initUpdater);
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => {
  buildMenu();
  try {
    srv = await startServer({ port: config.DEFAULT_PORT, fallback: true, middleware: content.middleware() });
  } catch (e) {
    dialog.showErrorBox('Ancients Arena', `Le serveur du jeu n'a pas pu démarrer : ${e.message}`);
    app.quit();
    return;
  }
  ownOrigin = `http://localhost:${srv.port}`;
  createWindow();
});
app.on('window-all-closed', async () => {
  stopHosting();
  await srv?.stop().catch(() => {});
  app.quit();
});
