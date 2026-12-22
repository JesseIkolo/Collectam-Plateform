const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const MessageOutbox = require('../models/MessageOutbox');
const WaitingUser = require('../models/WaitingUser');
const User = require('../models/User');

let mongod;
const token = () => ({ 'X-Bridge-Token': process.env.BRIDGE_TOKEN });
const join = (overrides = {}) => request(app).post('/api/waiting-list')
    .send({ name: 'Mireille Nkotto', phone: '699123456', quartier: 'Bonamoussadi', consent: true, ...overrides });

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await WaitingUser.init();
});

afterEach(async () => {
    await Promise.all([MessageOutbox.deleteMany({}), WaitingUser.deleteMany({}), User.deleteMany({})]);
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('accès à la file du pont', () => {
    it('refuse sans jeton ou avec un mauvais jeton', async () => {
        expect((await request(app).get('/api/bridge/outbox')).status).toBe(401);
        expect((await request(app).get('/api/bridge/outbox').set('X-Bridge-Token', 'faux')).status).toBe(401);
    });

    it('renvoie une file vide avec le bon jeton', async () => {
        const res = await request(app).get('/api/bridge/outbox').set(token());
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, data: { items: [] } });
    });
});

describe('confirmation de waitlist', () => {
    it('dépose un message avec la position et le lien de parrainage', async () => {
        const joined = await join();
        const res = await request(app).get('/api/bridge/outbox').set(token());
        expect(res.body.data.items).toHaveLength(1);
        const [item] = res.body.data.items;
        expect(item.phone).toBe('+237699123456');
        expect(item.kind).toBe('waitlist');
        expect(item.message).toContain('Mireille');
        expect(item.message).toContain('n° 1');
        expect(item.message).toContain(`https://collectam.test/i/${joined.body.referralCode.toLowerCase()}`);
    });

    it('rédige le message dans la langue du site', async () => {
        await join({ lang: 'en' });
        const res = await request(app).get('/api/bridge/outbox').set(token());
        expect(res.body.data.items[0].message).toMatch(/^Collectam: you’re in, Mireille!/);
    });

    it('conserve la file une semaine', async () => {
        await join();
        const entry = await MessageOutbox.findOne({});
        const days = (entry.expiresAt - Date.now()) / 86400000;
        expect(days).toBeGreaterThan(6.9);
        expect(days).toBeLessThanOrEqual(7);
    });
});

describe('code OTP', () => {
    it('dépose le code à l’inscription, pour dix minutes', async () => {
        await request(app).post('/api/auth/register').send({
            firstName: 'Aïcha', lastName: 'Mbarga', name: 'Aïcha Mbarga', username: 'aicha.mbarga',
            email: 'aicha@example.com', phone: '+237650000001', password: 'motdepasse-solide', type: 'domestique',
        });
        const user = await User.findOne({ email: 'aicha@example.com' });
        const entry = await MessageOutbox.findOne({ kind: 'otp' });
        expect(entry.phone).toBe('+237650000001');
        expect(entry.message).toContain(user.otp.code);
        expect((entry.expiresAt - Date.now()) / 60000).toBeLessThanOrEqual(10);
    });
});

describe('marquage « envoyé »', () => {
    it('retire le message de la file', async () => {
        await join();
        const { body } = await request(app).get('/api/bridge/outbox').set(token());
        const id = body.data.items[0].id;
        const sent = await request(app).post(`/api/bridge/outbox/${id}/sent`).set(token());
        expect(sent.status).toBe(200);
        expect(sent.body.data.status).toBe('sent');
        expect((await request(app).get('/api/bridge/outbox').set(token())).body.data.items).toHaveLength(0);
        // Un second marquage ne trouve plus rien.
        expect((await request(app).post(`/api/bridge/outbox/${id}/sent`).set(token())).status).toBe(404);
    });

    it('répond 404 pour un identifiant inconnu ou mal formé, et 401 sans jeton', async () => {
        expect((await request(app).post('/api/bridge/outbox/abc/sent').set(token())).status).toBe(404);
        expect((await request(app).post(`/api/bridge/outbox/${new mongoose.Types.ObjectId()}/sent`).set(token())).status).toBe(404);
        expect((await request(app).post(`/api/bridge/outbox/${new mongoose.Types.ObjectId()}/sent`)).status).toBe(401);
    });

    it('ne renvoie pas les messages expirés', async () => {
        await MessageOutbox.create({ kind: 'otp', phone: '+237650000001', message: 'périmé', expiresAt: new Date(Date.now() - 1000) });
        expect((await request(app).get('/api/bridge/outbox').set(token())).body.data.items).toHaveLength(0);
    });
});
