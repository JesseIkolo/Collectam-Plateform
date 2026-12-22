const mongoose = require('mongoose');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Connexion à MongoDB avec plusieurs tentatives (PRD : 3 tentatives espacées de 5 s).
async function connectDB(uri, { retries = 3, delayMs = 5000 } = {}) {
    let lastError;
    for (let attempt = 1; attempt <= retries; attempt += 1) {
        try {
            await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
            console.log('✅ Connecté à MongoDB');
            await repairIndexes().catch((err) => console.error(`Index des comptes : réparation impossible (${err.message})`));
            return mongoose.connection;
        } catch (err) {
            lastError = err;
            console.error(`Connexion MongoDB : tentative ${attempt}/${retries} échouée (${err.message})`);
            if (attempt < retries) await wait(delayMs);
        }
    }
    throw lastError;
}

// Une base créée avant l'inscription par téléphone garde l'ancien index unique sur l'e-mail.
// Il traite l'absence d'e-mail comme une valeur : un seul compte sans e-mail y est possible, et
// le deuxième échoue. Mongoose ne remplace pas un index existant de même nom : on le fait ici.
async function repairIndexes() {
    const User = require('../models/User');
    const indexes = await User.collection.indexes().catch(() => []);
    const outdated = indexes.find((index) => index.name === 'email_1' && !index.partialFilterExpression);
    if (!outdated) return false;
    await User.collection.dropIndex('email_1');
    await User.createIndexes();
    console.log('Index des comptes mis à jour : l’e-mail est maintenant facultatif.');
    return true;
}

module.exports = { connectDB, repairIndexes };
