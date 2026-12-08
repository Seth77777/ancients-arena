// ============================================================
// Télécharge cloudflared.exe (Windows 64 bits, dernière version officielle Cloudflare) dans
// desktop/bin/, pour l'inclure dans l'installeur de l'appli (lien Internet du bouton « Héberger »).
// Lancé automatiquement par `npm run dist` / `npm run release` ; ne retélécharge pas s'il existe
// déjà (option --force pour le remplacer). Le fichier n'est pas versionné (.gitignore).
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_EXE = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';
const dest = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'desktop', 'bin', 'cloudflared.exe');

if (fs.existsSync(dest) && !process.argv.includes('--force')) {
  console.log(`cloudflared déjà présent : ${dest}`);
  process.exit(0);
}

console.log('Téléchargement de cloudflared…');
const res = await fetch(URL_EXE);
if (!res.ok) { console.error(`Échec du téléchargement (HTTP ${res.status})`); process.exit(1); }
const buf = Buffer.from(await res.arrayBuffer());
// Contrôle minimal : un exécutable Windows commence par « MZ »
if (buf.length < 1e6 || buf[0] !== 0x4d || buf[1] !== 0x5a) { console.error('Fichier reçu invalide'); process.exit(1); }
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, buf);
console.log(`cloudflared enregistré (${(buf.length / 1e6).toFixed(1)} Mo) : ${dest}`);
