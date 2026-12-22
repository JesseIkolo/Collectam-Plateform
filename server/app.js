// app.js : l'application Express, sans connexion à la base ni écoute réseau
// (server.js s'en charge), pour pouvoir la tester avec Supertest.
const express = require('express');
const morgan = require('morgan');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const fs = require('fs');
const cookieParser = require('cookie-parser');
const config = require('./config/env');
const rateLimits = require('./middlewares/rateLimits');

const app = express();

// Derrière un proxy inverse, l'adresse du visiteur vient de X-Forwarded-For : voir TRUST_PROXY dans config/env.js.
app.set('trust proxy', config.trustProxy);

// CORS (doit être AVANT helmet, rate limiter, etc.)
app.use(cors({
    origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('CORS_NOT_ALLOWED'));
        }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
}));

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Sécurité HTTP
app.use(helmet());

// Fichiers statiques (ex : images, documents)
app.use('/uploads', express.static(config.uploadDir, { index: false, dotfiles: 'deny', setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff') }));

if (!config.isTest) {
    // Logs HTTP (fichier + console). Le dossier logs/ est ignoré par git : on le crée au besoin.
    const logsDir = path.join(__dirname, 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const logStream = fs.createWriteStream(path.join(logsDir, 'access.log'), { flags: 'a' });
    app.use(morgan('combined', { stream: logStream }));
    app.use(morgan('dev'));
}

// Garde-fou de débit (voir middlewares/rateLimits.js). Placé après les logs : les refus 429 y apparaissent,
// c'est ce qui permet de régler les seuils. Les routes sensibles ont en plus leur propre limite.
app.use(rateLimits.api);

// Routes de l'API
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api', require('./routes'));

// Servir le front compilé en production, s'il existe
const frontBuild = path.join(__dirname, '../webapp/build');
if (config.isProduction && fs.existsSync(frontBuild)) {
    app.use(express.static(frontBuild));
    app.get('/{*splat}', (req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        res.sendFile(path.join(frontBuild, 'index.html'));
    });
}

// 404
app.use((req, res) => {
    res.status(404).json({ message: 'Ressource non trouvée' });
});

// Erreurs globales (inclut l'erreur CORS)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (err && err.message === 'CORS_NOT_ALLOWED') {
        console.error('CORS interdit pour cette origine:', req.headers.origin);
        return res.status(403).json({ message: 'CORS interdit : origine non autorisée' });
    }
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ message: 'Corps de requête JSON invalide' });
    }
    console.error('Erreur middleware global:', err.stack || err);
    res.status(500).json({ message: 'Erreur serveur' });
});

module.exports = app;
