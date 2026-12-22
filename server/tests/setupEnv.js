// Variables d'environnement des tests, définies avant le chargement de l'application.
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.CORS_ORIGIN = 'http://localhost:3000';
process.env.BRIDGE_TOKEN = crypto.randomBytes(32).toString('hex');
process.env.SITE_URL = 'https://collectam.test';
// Pas de proxy devant l'API des tests, quel que soit le server/.env de la machine.
process.env.TRUST_PROXY = '';
// Les photos des tests vont dans un dossier temporaire, jamais dans server/uploads.
process.env.UPLOAD_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'collectam-test-'));
// Même chose pour les pièces privées des dossiers collecteur.
process.env.PRIVATE_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'collectam-test-private-'));
