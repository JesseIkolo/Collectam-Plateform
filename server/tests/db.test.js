const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const { repairIndexes } = require('../config/db');

let mongod;

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('index des comptes', () => {
    it('remplace l’ancien index sur l’e-mail, qui refusait un deuxième compte sans e-mail', async () => {
        // État d'une base créée avant l'inscription par téléphone.
        await User.collection.createIndex({ email: 1 }, { unique: true, name: 'email_1' });
        await User.create({ name: 'Premier Compte', phone: '+237650000001' });
        await expect(User.create({ name: 'Second Compte', phone: '+237650000002' })).rejects.toThrow(/E11000/);

        expect(await repairIndexes()).toBe(true);
        await expect(User.create({ name: 'Second Compte', phone: '+237650000002' })).resolves.toBeTruthy();
        // L'unicité reste vraie pour les e-mails renseignés.
        await User.create({ name: 'Avec E-mail', phone: '+237650000003', email: 'a@exemple.cm' });
        await expect(User.create({ name: 'Même E-mail', phone: '+237650000004', email: 'a@exemple.cm' })).rejects.toThrow(/E11000/);
        // Rien à refaire au démarrage suivant.
        expect(await repairIndexes()).toBe(false);
    });
});
