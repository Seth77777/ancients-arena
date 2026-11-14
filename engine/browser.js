// ============================================================
// PONT NAVIGATEUR : expose le moteur aux scripts classiques de l'interface (js/*.js)
// Chargé en <script type="module"> AVANT les scripts de l'UI, eux-mêmes en `defer` : le
// navigateur exécute modules et scripts différés dans l'ordre du document.
// L'interface continue d'utiliser les mêmes noms globaux qu'avant (HERO_TYPES, isWall,
// GameState...), mais il n'existe plus qu'une seule implémentation des règles : celle-ci.
// ============================================================

import * as Engine from './index.js';

globalThis.Engine = Engine;
for (const [name, value] of Object.entries(Engine)) {
  if (!(name in globalThis)) globalThis[name] = value;
}
