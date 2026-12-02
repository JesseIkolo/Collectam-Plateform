const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const WaitingUser = require('../models/WaitingUser');

let mongod;

const valid = {
    name: 'Mireille Nkotto',
    phone: '6 99 12 34 56',
    quartier: 'Bonamoussadi',
    profile: 'menage',
    consent: true,
};

const register = (overrides = {}) => request(app).post('/api/waiting-list').send({ ...valid, ...overrides });

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await WaitingUser.init();
});

afterEach(async () => {
    await WaitingUser.deleteMany({});
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('POST /api/waiting-list', () => {
    it('inscrit une personne et renvoie sa position et son code', async () => {
        const res = await register();
        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({ firstName: 'Mireille', quartier: 'Bonamoussadi', position: 1, sponsored: false });
        expect(res.body.referralCode).toMatch(/^MIREILLE-[A-Z0-9]{3}$/);
        const saved = await WaitingUser.findOne({});
        expect(saved.phone).toBe('+237699123456');
        expect(saved.consentWhatsapp).toBe(true);
    });

    it('ne renvoie aucune donnée personnelle au-delà du prénom', async () => {
        const res = await register({ email: 'mireille@example.com' });
        expect(JSON.stringify(res.body)).not.toMatch(/699123456|example\.com|Nkotto/);
    });

    it('accepte les écritures courantes du numéro', async () => {
        expect((await register({ phone: '+237 699 12 34 56' })).status).toBe(201);
        expect((await register({ phone: '00237 677 00 00 01', name: 'Paul Essomba' })).status).toBe(201);
        expect((await register({ phone: '655000002', name: 'Rose Fotso' })).status).toBe(201);
    });

    it('refuse un numéro qui n’est pas un mobile camerounais', async () => {
        const res = await register({ phone: '0612345678' });
        expect(res.status).toBe(400);
        expect(res.body.errors.phone).toBeDefined();
    });

    it('signale chaque champ manquant', async () => {
        const res = await request(app).post('/api/waiting-list').send({});
        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors).sort()).toEqual(['consent', 'name', 'phone', 'quartier']);
    });

    it('refuse sans accord WhatsApp', async () => {
        const res = await register({ consent: false });
        expect(res.status).toBe(400);
        expect(res.body.errors.consent).toBeDefined();
    });

    it('refuse un numéro déjà inscrit', async () => {
        await register();
        const res = await register({ phone: '+237699123456', name: 'Autre Personne' });
        expect(res.status).toBe(409);
        expect(res.body.errors.phone).toBeDefined();
        expect(await WaitingUser.countDocuments()).toBe(1);
    });

    it('accepte plusieurs inscriptions sans e-mail', async () => {
        expect((await register()).status).toBe(201);
        expect((await register({ phone: '677000001', name: 'Paul Essomba' })).status).toBe(201);
    });

    it('refuse un e-mail déjà inscrit', async () => {
        await register({ email: 'foyer@example.com' });
        const res = await register({ phone: '677000001', email: 'Foyer@Example.com' });
        expect(res.status).toBe(409);
        expect(res.body.errors.email).toBeDefined();
    });

    it('calcule la position par quartier, sans tenir compte des accents ni de la casse', async () => {
        await register({ quartier: 'Bépanda' });
        await register({ phone: '677000001', quartier: 'Akwa' });
        const res = await register({ phone: '677000002', quartier: 'bepanda' });
        expect(res.body.position).toBe(2);
    });

    it('rattache l’inscription au parrain et incrémente son compteur', async () => {
        const sponsor = await register();
        const res = await register({ phone: '677000001', name: 'Paul Essomba', referralCode: sponsor.body.referralCode.toLowerCase() });
        expect(res.status).toBe(201);
        expect(res.body.sponsored).toBe(true);
        const saved = await WaitingUser.findOne({ referralCode: sponsor.body.referralCode });
        expect(saved.referralsCount).toBe(1);
    });

    it('enregistre la position arrondie à environ 100 m', async () => {
        const res = await register({ location: { lat: 4.0894567, lng: 9.7401234, accuracy: 18.4 } });
        expect(res.status).toBe(201);
        expect(JSON.stringify(res.body)).not.toMatch(/4\.089|9\.74/);
        const saved = await WaitingUser.findOne({});
        expect(saved.location.toObject()).toEqual({ lat: 4.089, lng: 9.74, accuracy: 18 });
    });

    it('n’enregistre aucune position si elle n’est pas partagée', async () => {
        await register();
        const saved = await WaitingUser.findOne({}).lean();
        expect(saved.location).toBeUndefined();
    });

    it('refuse une position hors limites', async () => {
        const res = await register({ location: { lat: 120, lng: 9.7 } });
        expect(res.status).toBe(400);
        expect(res.body.errors.location).toBeDefined();
    });

    it('ignore un code de parrainage inconnu', async () => {
        const res = await register({ referralCode: 'INCONNU-999' });
        expect(res.status).toBe(201);
        expect(res.body.sponsored).toBe(false);
    });
});

describe('GET /api/waiting-list/count', () => {
    it('renvoie le nombre d’inscrits', async () => {
        await register();
        await register({ phone: '677000001' });
        const res = await request(app).get('/api/waiting-list/count');
        expect(res.status).toBe(200);
        expect(res.body.count).toBe(2);
    });
});

describe('GET /api/waiting-list/invite/:code', () => {
    it('renvoie seulement le prénom du parrain', async () => {
        const sponsor = await register();
        const res = await request(app).get(`/api/waiting-list/invite/${sponsor.body.referralCode}`);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ firstName: 'Mireille', referralCode: sponsor.body.referralCode });
    });

    it('répond 404 pour un code inconnu ou mal formé', async () => {
        expect((await request(app).get('/api/waiting-list/invite/ABC-123')).status).toBe(404);
        expect((await request(app).get('/api/waiting-list/invite/%7B%22%24ne%22%3A1%7D')).status).toBe(404);
    });
});
