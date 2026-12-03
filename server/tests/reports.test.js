const fs = require('fs');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/User');
const Report = require('../models/Report');

let mongod;
let seq = 0;
// Plus petit fichier reconnu comme JPEG : seuls les premiers octets sont examinés.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16, 1)]);
const NDOKOTI = { lat: 4.0434, lng: 9.7437 };
const valid = { ...NDOKOTI, accuracy: 8, quartier: 'Ndokoti', landmark: 'Derrière la station-service', types: ['plastiques', 'encombrants'], volume: 'camion', place: 'voie_publique', comment: 'Le tas grossit depuis une semaine.' };

const makeUser = async (role = 'user') => {
    seq += 1;
    const user = await User.create({ name: `Personne ${seq}`, phone: `+2376500000${String(seq).padStart(2, '0')}`, role });
    return { user, auth: { Authorization: `Bearer ${jwt.sign({ id: user._id, role }, process.env.JWT_SECRET)}` } };
};
const send = (auth, data = valid, files = [JPEG]) => {
    const req = request(app).post('/api/reports').set(auth).field('data', JSON.stringify(data));
    files.forEach((buffer, i) => req.attach('photos', buffer, `photo-${i}.jpg`));
    return req;
};
const uploaded = () => { try { return fs.readdirSync(path.join(process.env.UPLOAD_DIR, 'reports')); } catch { return []; } };

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([User.init(), Report.init()]);
});

afterEach(async () => {
    await Promise.all([User.deleteMany({}), Report.deleteMany({})]);
    fs.rmSync(path.join(process.env.UPLOAD_DIR, 'reports'), { recursive: true, force: true });
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('POST /api/reports', () => {
    it('crée un signalement en vérification et enregistre les photos', async () => {
        const { auth } = await makeUser();
        const res = await send(auth, valid, [JPEG, PNG]);
        expect(res.status).toBe(201);
        expect(res.body.report).toMatchObject({ lat: 4.0434, lng: 9.7437, quartier: 'Ndokoti', types: ['plastiques', 'encombrants'], volume: 'camion', status: 'en_verification', mine: true, confirmations: 0 });
        expect(res.body.report.photos).toHaveLength(2);
        expect(res.body.report.photos[0]).toMatch(/^\/uploads\/reports\/[0-9a-f]{32}\.jpg$/);
        expect(res.body.report.photos[1]).toMatch(/\.png$/);
        expect(uploaded()).toHaveLength(2);
        // La photo est servie telle quelle, sans interprétation du type par le navigateur.
        const photo = await request(app).get(res.body.report.photos[0]);
        expect(photo.status).toBe(200);
        expect(photo.headers['x-content-type-options']).toBe('nosniff');
    });

    it('exige une connexion', async () => {
        const res = await request(app).post('/api/reports').field('data', JSON.stringify(valid)).attach('photos', JPEG, 'a.jpg');
        expect(res.status).toBe(401);
        expect(uploaded()).toHaveLength(0);
    });

    it('refuse un signalement sans photo, sans type ou sans volume', async () => {
        const { auth } = await makeUser();
        const res = await send(auth, { ...valid, types: [], volume: undefined }, []);
        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors).sort()).toEqual(['photos', 'types', 'volume']);
        expect(await Report.countDocuments()).toBe(0);
    });

    it('refuse un fichier qui n’est pas une image, même nommé .jpg', async () => {
        const { auth } = await makeUser();
        const res = await send(auth, valid, [Buffer.from('<script>alert(1)</script>'.padEnd(40, ' '))]);
        expect(res.status).toBe(400);
        expect(res.body.errors.photos).toBeDefined();
        expect(uploaded()).toHaveLength(0);
    });

    it('refuse plus de trois photos et une photo de plus de 2 Mo', async () => {
        const { auth } = await makeUser();
        expect((await send(auth, valid, [JPEG, JPEG, JPEG, JPEG])).status).toBe(400);
        const big = Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)]);
        expect((await send(auth, valid, [big])).status).toBe(413);
        expect(uploaded()).toHaveLength(0);
    });

    it('demande la nature du déchet dangereux', async () => {
        const { auth } = await makeUser();
        const missing = await send(auth, { ...valid, types: ['dangereux'] });
        expect(missing.status).toBe(400);
        expect(missing.body.errors.hazard).toBeDefined();
        const ok = await send(auth, { ...valid, types: ['dangereux'], hazard: 'medical' });
        expect(ok.status).toBe(201);
        expect(ok.body.report.hazard).toBe('medical');
    });

    it('ignore les champs qui ne viennent pas du formulaire', async () => {
        const { auth, user } = await makeUser();
        const other = await makeUser();
        const res = await send(auth, { ...valid, status: 'nettoye', reporter: String(other.user._id) });
        expect(res.body.report.status).toBe('en_verification');
        expect(String((await Report.findOne({})).reporter)).toBe(String(user._id));
    });

    it('limite à 10 signalements par jour et par personne', async () => {
        const { auth, user } = await makeUser();
        await Report.insertMany(Array.from({ length: 10 }, () => ({ reporter: user._id, location: { type: 'Point', coordinates: [9.7, 4.05] }, photos: ['reports/x.jpg'], types: ['plastiques'], volume: 'sacs' })));
        const res = await send(auth);
        expect(res.status).toBe(429);
        expect(uploaded()).toHaveLength(0);
    });
});

describe('doublons', () => {
    it('signale un dépôt déjà déclaré à moins de 50 m, et pas au-delà', async () => {
        const first = await makeUser();
        const created = await send(first.auth);
        const second = await makeUser();
        // Environ 18 m plus au nord.
        const close = await request(app).get('/api/reports/nearby').query({ lat: NDOKOTI.lat + 0.00016, lng: NDOKOTI.lng }).set(second.auth);
        expect(close.body.reports).toHaveLength(1);
        expect(close.body.reports[0]).toMatchObject({ id: created.body.report.id, types: ['plastiques', 'encombrants'], mine: false });
        expect(close.body.reports[0].distance).toBeGreaterThan(10);
        expect(close.body.reports[0].distance).toBeLessThan(25);
        const far = await request(app).get('/api/reports/nearby').query({ lat: NDOKOTI.lat + 0.002, lng: NDOKOTI.lng }).set(second.auth);
        expect(far.body.reports).toHaveLength(0);
    });

    it('compte une seule confirmation par personne, et aucune pour l’auteur', async () => {
        const first = await makeUser();
        const { body } = await send(first.auth);
        const second = await makeUser();
        const url = `/api/reports/${body.report.id}/confirm`;
        expect((await request(app).post(url).set(second.auth)).body).toEqual({ confirmations: 1, already: false });
        expect((await request(app).post(url).set(second.auth)).body).toEqual({ confirmations: 1, already: true });
        expect((await request(app).post(url).set(first.auth)).status).toBe(400);
    });
});

describe('lecture', () => {
    it('liste mes signalements, pas ceux des autres', async () => {
        const first = await makeUser();
        const second = await makeUser();
        await send(first.auth);
        await send(second.auth, { ...valid, quartier: 'Akwa', lat: 4.0525, lng: 9.6963 });
        const res = await request(app).get('/api/reports/mine').set(first.auth);
        expect(res.body.reports).toHaveLength(1);
        expect(res.body.reports[0].quartier).toBe('Ndokoti');
    });

    it('ne montre pas à un tiers un signalement non vérifié', async () => {
        const first = await makeUser();
        const second = await makeUser();
        const { body } = await send(first.auth);
        expect((await request(app).get(`/api/reports/${body.report.id}`).set(second.auth)).status).toBe(404);
        expect((await request(app).get(`/api/reports/${body.report.id}`).set(first.auth)).status).toBe(200);
    });

    it('ne donne à un tiers que la fiche publique d’un signalement vérifié, sans photo ni texte libre', async () => {
        const first = await makeUser();
        const second = await makeUser();
        const staff = await makeUser('manager');
        const { body } = await send(first.auth, { ...valid, types: ['dangereux'], hazard: 'medical' });
        await Report.updateOne({ _id: body.report.id }, { status: 'valide' });
        const url = `/api/reports/${body.report.id}`;

        const other = await request(app).get(url).set(second.auth);
        expect(other.status).toBe(200);
        expect(Object.keys(other.body.report).sort()).toEqual(['confirmations', 'createdAt', 'id', 'lat', 'lng', 'mine', 'place', 'quartier', 'status', 'types', 'volume']);
        expect(other.body.report).toMatchObject({ quartier: 'Ndokoti', status: 'valide', mine: false });

        // L'auteur et l'équipe gardent la fiche complète.
        const full = { photos: [expect.any(String)], landmark: 'Derrière la station-service', comment: 'Le tas grossit depuis une semaine.', hazard: 'medical' };
        expect((await request(app).get(url).set(first.auth)).body.report).toMatchObject({ ...full, mine: true });
        expect((await request(app).get(url).set(staff.auth)).body.report).toMatchObject({ ...full, mine: false });
    });

    it('la carte publique ne contient que les signalements vérifiés, sans photo ni auteur', async () => {
        const first = await makeUser();
        const { body } = await send(first.auth);
        expect((await request(app).get('/api/reports/map')).body.reports).toHaveLength(0);
        await Report.updateOne({ _id: body.report.id }, { status: 'valide' });
        const res = await request(app).get('/api/reports/map');
        expect(res.body.reports).toHaveLength(1);
        expect(Object.keys(res.body.reports[0]).sort()).toEqual(['createdAt', 'id', 'lat', 'lng', 'quartier', 'status', 'types']);
    });

    it('la carte publique donne ses chiffres : signalés, nettoyés, quartiers', async () => {
        const { auth } = await makeUser();
        const a = await send(auth);
        const b = await send(auth, { ...valid, quartier: 'Akwa', lat: 4.0525, lng: 9.6963 });
        await send(auth, { ...valid, quartier: 'Makepe', lat: 4.0817, lng: 9.7545 });
        await Report.updateOne({ _id: a.body.report.id }, { status: 'valide' });
        await Report.updateOne({ _id: b.body.report.id }, { status: 'nettoye' });
        const res = await request(app).get('/api/reports/map');
        // Le troisième est encore en vérification : il ne compte nulle part.
        expect(res.body.stats).toEqual({ reported: 2, cleaned: 1, quartiers: 2 });
    });

    it('la fiche publique d’un point n’existe qu’après vérification, sans photo, auteur ni texte libre', async () => {
        const first = await makeUser();
        const second = await makeUser();
        const { body } = await send(first.auth);
        const url = `/api/reports/map/${body.report.id}`;
        expect((await request(app).get(url)).status).toBe(404);
        await Report.updateOne({ _id: body.report.id }, { status: 'valide' });
        await request(app).post(`/api/reports/${body.report.id}/confirm`).set(second.auth);
        const res = await request(app).get(url);
        expect(res.status).toBe(200);
        expect(res.body.report).toMatchObject({ quartier: 'Ndokoti', volume: 'camion', place: 'voie_publique', status: 'valide', confirmations: 1 });
        expect(Object.keys(res.body.report).sort()).toEqual(['confirmations', 'createdAt', 'id', 'lat', 'lng', 'place', 'quartier', 'status', 'types', 'volume']);
        expect((await request(app).get('/api/reports/map/pas-un-identifiant')).status).toBe(404);
    });
});

describe('modération', () => {
    it('est réservée à l’équipe', async () => {
        const { auth } = await makeUser();
        const created = await send(auth);
        expect((await request(app).get('/api/reports').set(auth)).status).toBe(403);
        expect((await request(app).patch(`/api/reports/${created.body.report.id}/status`).set(auth).send({ status: 'valide' })).status).toBe(403);
    });

    it('valide un signalement, qui apparaît alors sur la carte', async () => {
        const { auth } = await makeUser();
        const staff = await makeUser('manager');
        const created = await send(auth);
        const queue = await request(app).get('/api/reports').set(staff.auth);
        expect(queue.body.reports).toHaveLength(1);
        // L'équipe voit qui signale, pas son numéro.
        expect(queue.body.reports[0].reporter).toEqual({ name: expect.any(String), total: 1, validated: 0 });
        const res = await request(app).patch(`/api/reports/${created.body.report.id}/status`).set(staff.auth).send({ status: 'valide' });
        expect(res.body.report.status).toBe('valide');
        expect((await request(app).get('/api/reports/map')).body.reports).toHaveLength(1);
    });

    it('donne la taille de chaque file et l’historique de l’auteur', async () => {
        const first = await makeUser();
        const second = await makeUser();
        const staff = await makeUser('manager');
        const a = await send(first.auth);
        await send(first.auth, { ...valid, quartier: 'Akwa', lat: 4.0525, lng: 9.6963 });
        await send(second.auth, { ...valid, quartier: 'Makepe', lat: 4.0817, lng: 9.7545 });
        await Report.updateOne({ _id: a.body.report.id }, { status: 'valide' });
        const res = await request(app).get('/api/reports').set(staff.auth);
        expect(res.body.counts).toEqual({ en_verification: 2, valide: 1, assigne: 0, nettoye: 0, rejete: 0, doublon: 0 });
        expect(res.body.reports).toHaveLength(2);
        const fromFirst = res.body.reports.find((r) => r.quartier === 'Akwa');
        expect(fromFirst.reporter).toMatchObject({ name: first.user.name, total: 2, validated: 1 });
        expect(res.body.reports.find((r) => r.quartier === 'Makepe').reporter).toMatchObject({ total: 1, validated: 0 });
    });

    it('laisse l’équipe chercher l’original d’un doublon jusqu’à 200 m, pas les autres', async () => {
        const first = await makeUser();
        const second = await makeUser();
        const staff = await makeUser('manager');
        await send(first.auth);
        // Environ 110 m plus au nord : hors du rayon de 50 m, dans celui de l'équipe.
        const at = { lat: NDOKOTI.lat + 0.001, lng: NDOKOTI.lng, radius: 150 };
        expect((await request(app).get('/api/reports/nearby').query(at).set(second.auth)).body.reports).toHaveLength(0);
        const wide = await request(app).get('/api/reports/nearby').query(at).set(staff.auth);
        expect(wide.body.reports).toHaveLength(1);
        expect(wide.body.reports[0].quartier).toBe('Ndokoti');
        const tooWide = await request(app).get('/api/reports/nearby').query({ lat: NDOKOTI.lat + 0.004, lng: NDOKOTI.lng, radius: 5000 }).set(staff.auth);
        expect(tooWide.body.reports).toHaveLength(0);
    });

    it('exige un motif pour rejeter, et le montre à l’auteur', async () => {
        const { auth } = await makeUser();
        const staff = await makeUser('admin');
        const created = await send(auth);
        const url = `/api/reports/${created.body.report.id}/status`;
        expect((await request(app).patch(url).set(staff.auth).send({ status: 'rejete' })).status).toBe(400);
        expect((await request(app).patch(url).set(staff.auth).send({ status: 'rejete', reason: 'Photo trop floue' })).status).toBe(200);
        const mine = await request(app).get('/api/reports/mine').set(auth);
        expect(mine.body.reports[0]).toMatchObject({ status: 'rejete', rejectionReason: 'Photo trop floue' });
    });

    it('rattache un doublon au signalement d’origine', async () => {
        const first = await makeUser();
        const second = await makeUser();
        const staff = await makeUser('manager');
        const original = await send(first.auth);
        const dup = await send(second.auth);
        const res = await request(app).patch(`/api/reports/${dup.body.report.id}/status`).set(staff.auth).send({ status: 'doublon', duplicateOf: original.body.report.id });
        expect(res.body.report.status).toBe('doublon');
        expect((await Report.findById(original.body.report.id)).confirmations).toHaveLength(1);
        const self = await request(app).patch(`/api/reports/${dup.body.report.id}/status`).set(staff.auth).send({ status: 'doublon', duplicateOf: dup.body.report.id });
        expect(self.status).toBe(400);
    });
});
