const mongoose = require('mongoose');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Connexion à MongoDB avec plusieurs tentatives (PRD : 3 tentatives espacées de 5 s).
async function connectDB(uri, { retries = 3, delayMs = 5000 } = {}) {
    let lastError;
    for (let attempt = 1; attempt <= retries; attempt += 1) {
        try {
            await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
            console.log('✅ Connecté à MongoDB');
            return mongoose.connection;
        } catch (err) {
            lastError = err;
            console.error(`Connexion MongoDB : tentative ${attempt}/${retries} échouée (${err.message})`);
            if (attempt < retries) await wait(delayMs);
        }
    }
    throw lastError;
}

module.exports = { connectDB };
