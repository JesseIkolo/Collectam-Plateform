#!/usr/bin/env node
// Crée un compte professionnel (équipe Collectam, entreprise, institution) pour la console web.
//
//   node scripts/createProAccount.js --phone "6 99 12 34 56" --name "Flore Ngo" --role admin
//
// Le mot de passe est demandé au clavier, sans s'afficher. Pour un usage automatisé,
// le fournir dans la variable d'environnement PRO_PASSWORD. Rôles : admin, manager, user.
const readline = require('readline');
const mongoose = require('mongoose');
const config = require('../config/env');
const User = require('../models/User');
const passwordPolicy = require('../services/passwordPolicy');
const { normalizeCameroonPhone } = require('../utils/phone');

const arg = (name) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : undefined;
};

const askHidden = (question) => new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.stdoutMuted = false;
    rl._writeToOutput = (text) => { if (!rl.stdoutMuted) rl.output.write(text); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
    rl.stdoutMuted = true;
});

(async () => {
    const phone = normalizeCameroonPhone(arg('phone'));
    const name = (arg('name') || '').trim();
    const role = arg('role') || 'manager';
    if (!phone || name.length < 2 || !['admin', 'manager', 'user'].includes(role)) {
        console.error('Usage : node scripts/createProAccount.js --phone "6 99 12 34 56" --name "Nom Prénom" --role admin|manager|user');
        process.exit(1);
    }
    const password = process.env.PRO_PASSWORD || await askHidden('Mot de passe (12 caractères minimum, une lettre et un chiffre) : ');
    const failed = passwordPolicy.check(password);
    if (failed.length) {
        console.error('Mot de passe refusé : 12 caractères au minimum, avec au moins une lettre et un chiffre.');
        process.exit(1);
    }

    await mongoose.connect(config.mongoUri);
    try {
        if (await User.exists({ phone })) {
            console.error(`Un compte existe déjà pour le ${phone}.`);
            process.exitCode = 1;
            return;
        }
        const user = await User.create({
            name,
            firstName: name.split(/\s+/)[0],
            phone,
            phoneVerifiedAt: new Date(),
            password,
            role,
            profile: role === 'user' ? 'entreprise' : undefined,
            type: role === 'user' ? 'entreprise' : 'domestique',
        });
        console.log(`Compte créé : ${user.name}, ${phone}, rôle ${role}.`);
    } finally {
        await mongoose.disconnect();
    }
})().catch((err) => { console.error(err.message); process.exit(1); });
