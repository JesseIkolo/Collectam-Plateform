// server.js : point d'entrée. Charge la configuration, connecte MongoDB, puis écoute.
const config = require('./config/env');
const { connectDB } = require('./config/db');
const app = require('./app');

async function start() {
    try {
        await connectDB(config.mongoUri);
    } catch (err) {
        console.error('Erreur de connexion à MongoDB:', err.message);
        process.exit(1);
    }
    app.listen(config.port, () => {
        console.log(`🚀 Serveur lancé sur le port ${config.port}`);
    });
}

start();
