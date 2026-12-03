// Configuration ESLint — sert surtout à détecter les identifiants non déclarés (no-undef) :
// le moteur est en modules ES (mode strict), une variable globale implicite y lèverait une erreur.
const globals = require('globals');

module.exports = [
  // Copie figée de l'ancien moteur (scripts classiques à globales) : référence pour les tests
  { ignores: ['tests/fixtures/**'] },
  {
    // Moteur et IA : doivent tourner dans Node ET dans le navigateur (pas de DOM, pas d'API Node)
    files: ['engine/**/*.js', 'ai/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      // Le moteur doit rester sans DOM : seuls les globaux communs Node/navigateur sont permis.
      globals: {
        console: 'readonly', globalThis: 'readonly', performance: 'readonly',
        setInterval: 'readonly', clearInterval: 'readonly',
      },
    },
    rules: { 'no-undef': 'error', 'no-unused-vars': 'off' },
  },
  {
    files: ['tools/**/*.js', 'tests/**/*.js', 'tests/**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    rules: { 'no-undef': 'error' },
  },
  // Test d'interface : le code passé à page.evaluate() s'exécute dans la page (globales du jeu)
  { files: ['tests/ui.test.mjs', 'tests/online.test.mjs'], rules: { 'no-undef': 'off' } },
];
