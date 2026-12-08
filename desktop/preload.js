// ============================================================
// Pont jeu ↔ appli de bureau (window.aaDesktop, utilisé par js/desktop.js).
// - Pages de SON serveur (http://localhost:PORT) : héberger, rejoindre, copier, mises à jour.
// - Pages du serveur d'un ami : seulement infos, « Quitter ce serveur » et mises à jour
//   (main.js revérifie l'origine de chaque appel).
// - Dans un navigateur ordinaire, window.aaDesktop n'existe pas : js/desktop.js ne fait rien.
// ============================================================
const { contextBridge, ipcRenderer } = require('electron');

if (/^https?:$/.test(location.protocol)) {
  const own = location.origin === ipcRenderer.sendSync('aa:own-origin');
  const api = {
    own,
    info:           () => ipcRenderer.invoke('aa:info'),
    leave:          () => ipcRenderer.invoke('aa:leave'),
    updateDownload: () => ipcRenderer.invoke('aa:update-download'),
    updateInstall:  () => ipcRenderer.invoke('aa:update-install'),
    onUpdate: cb => ipcRenderer.on('aa:update', (e, v) => cb(v)),
  };
  if (own) Object.assign(api, {
    host:     ()      => ipcRenderer.invoke('aa:host'),
    stopHost: ()      => ipcRenderer.invoke('aa:stop-host'),
    join:     address => ipcRenderer.invoke('aa:join', address),
    copy:     text    => ipcRenderer.invoke('aa:copy', text),
    onHost:   cb      => ipcRenderer.on('aa:host', (e, v) => cb(v)),
  });
  contextBridge.exposeInMainWorld('aaDesktop', api);
}
