// Variables d'environnement des tests, définies avant le chargement de l'application.
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.CORS_ORIGIN = 'http://localhost:3000';
process.env.BRIDGE_TOKEN = crypto.randomBytes(32).toString('hex');
process.env.SITE_URL = 'https://collectam.test';
