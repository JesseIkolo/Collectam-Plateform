#!/usr/bin/env node
// Dépannage : ouvre (ou ferme) les missions d'un collecteur sans passer par son dossier.
// La voie normale est la vérification du dossier dans la console (rubrique « Dossiers collecteur »).
//
//   node scripts/verifyCollector.js --phone "6 99 12 34 56"
//   node scripts/verifyCollector.js --phone "6 99 12 34 56" --revoke
const mongoose = require('mongoose');
const config = require('../config/env');
const User = require('../models/User');
const { normalizeCameroonPhone } = require('../utils/phone');

const arg = (name) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : undefined;
};

(async () => {
    const phone = normalizeCameroonPhone(arg('phone'));
    const revoke = process.argv.includes('--revoke');
    if (!phone) {
        console.error('Usage : node scripts/verifyCollector.js --phone "6 99 12 34 56" [--revoke]');
        process.exit(1);
    }
    await mongoose.connect(config.mongoUri);
    const user = await User.findOne({ phone });
    if (!user || user.role !== 'collector') {
        console.error('Aucun compte collecteur pour ce numéro.');
        await mongoose.disconnect();
        process.exit(1);
    }
    user.collectorVerifiedAt = revoke ? undefined : new Date();
    await user.save();
    console.log(revoke ? `Dossier retiré : ${user.name} ne reçoit plus de missions.` : `Dossier validé : ${user.name} peut recevoir des missions.`);
    await mongoose.disconnect();
})().catch((err) => {
    console.error(err.message);
    process.exit(1);
});
