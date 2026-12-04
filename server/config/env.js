// Configuration centralisée : toutes les variables d'environnement sont lues ici.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const JWT_SECRET_MIN_LENGTH = 32;

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < JWT_SECRET_MIN_LENGTH) {
    // Pas de valeur de repli : un secret connu permettrait de forger des jetons.
    throw new Error(
        `JWT_SECRET est absent ou trop court (${JWT_SECRET_MIN_LENGTH} caractères au minimum). ` +
        'Renseignez-le dans server/.env (voir server/.env.example).'
    );
}

const nodeEnv = process.env.NODE_ENV || 'development';

module.exports = {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
    port: Number(process.env.PORT) || 5000,
    mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/collectam',
    jwtSecret,
    jwtExpiresIn: '7d',
    // Pont WhatsApp : jeton partagé avec l'extension Chrome du staff (voir tools/whatsapp-bridge).
    bridgeToken: process.env.BRIDGE_TOKEN || '',
    // Adresse publique du site, utilisée dans les liens envoyés par message.
    siteUrl: (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
    // Fichiers envoyés (photos de signalement). Pilote « disk » : dossier local. « r2 » arrivera avec les clés Cloudflare.
    storageDriver: process.env.STORAGE_DRIVER || 'disk',
    uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'),
    // Fichiers privés (pièces du dossier collecteur) : hors du dossier servi en statique, lus par une route authentifiée.
    privateDir: process.env.PRIVATE_DIR || path.join(__dirname, '..', 'private'),
    corsOrigins: (process.env.CORS_ORIGIN || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
};
