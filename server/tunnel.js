// ============================================================
// Lien Internet Cloudflare (« quick tunnel ») pour jouer entre amis sans hébergeur.
// Activé par lancer-serveur.bat (variable AA_TUNNEL=1) ; les amis n'installent rien,
// ils ouvrent le lien https://xxx.trycloudflare.com affiché dans la fenêtre.
// Prérequis côté hôte : cloudflared (winget install Cloudflare.cloudflared).
// En cas d'échec : affiche les erreurs de cloudflared et réessaie (MAX_TRIES fois).
// ============================================================
const { spawn } = require('child_process');

const MAX_TRIES = 3;
const RETRY_MS  = 5000;

function startTunnel(port) {
  const exe = process.env.AA_CLOUDFLARED || 'cloudflared';
  let child = null, stopping = false, tries = 0;

  const stop = () => { stopping = true; try { child?.kill(); } catch (e) { /* déjà arrêté */ } };
  process.on('exit', stop);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { stop(); process.exit(0); });

  const launch = () => {
    tries++;
    let shown = false, buf = '';
    const errors = [];
    try {
      child = spawn(exe, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { windowsHide: true });
    } catch (e) {
      console.log(`Lien Internet impossible : ${e.message}`);
      return;
    }
    const onData = d => {
      const text = d.toString();
      // lignes d'erreur de cloudflared (gardées pour les afficher si le tunnel s'arrête)
      for (const line of text.split(/\r?\n/)) if (/\b(ERR|FTL)\b|error|failed/i.test(line)) errors.push(line.trim());
      if (errors.length > 8) errors.splice(0, errors.length - 8);
      if (shown) return;
      buf = (buf + text).slice(-4000);
      const m = buf.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (!m) return;
      shown = true;
      console.log('');
      console.log('==============================================================');
      console.log('  Lien Internet à envoyer à tes amis :');
      console.log(`  ${m[0]}`);
      console.log('  (il change à chaque lancement ; attends quelques secondes s\'il ne s\'ouvre pas tout de suite)');
      console.log('==============================================================');
      console.log('');
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', e => {
      stopping = true;   // pas de nouvel essai : cloudflared absent ou non exécutable
      console.log(e.code === 'ENOENT'
        ? 'cloudflared est introuvable : installe-le avec « winget install Cloudflare.cloudflared » puis relance.'
        : `Lien Internet impossible : ${e.message}`);
    });
    child.on('exit', code => {
      if (stopping) return;
      console.log(`\nLien Internet arrêté (code ${code}).`);
      if (errors.length) {
        console.log('Message de cloudflared :');
        errors.forEach(l => console.log(`  ${l}`));
      }
      if (errors.some(l => /429|Too Many Requests/i.test(l))) {
        console.log('Cloudflare limite le nombre de liens créés : attends quelques minutes puis relance.');
      }
      if (tries < MAX_TRIES) {
        console.log(`Nouvel essai dans ${RETRY_MS / 1000} s (${tries + 1}/${MAX_TRIES})...`);
        setTimeout(() => { if (!stopping) launch(); }, RETRY_MS);
      } else {
        console.log('Lien Internet abandonné ; le serveur reste accessible par les adresses ci-dessus (Hamachi, réseau local).');
      }
    });
  };
  launch();
}

module.exports = { startTunnel };
