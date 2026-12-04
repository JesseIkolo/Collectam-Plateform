const fs = require('fs');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/User');
const Dossier = require('../models/CollectorDossier');
const MessageOutbox = require('../models/MessageOutbox');

let mongod;
let seq = 0;
// Plus petits fichiers reconnus comme images : seuls les premiers octets sont examinés.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16, 1)]);
const KINDS = ['idFront', 'idBack', 'portrait', 'vehicle'];
const MOMO = { operator: 'mtn', number: '6 77 00 00 01', holder: 'Hervé Nkotto' };

const makeUser = async (role = 'user') => {
    seq += 1;
    const user = await User.create({ name: `Personne ${seq}`, phone: `+2376500000${String(seq).padStart(2, '0')}`, role, lang: 'fr' });
    return { user, auth: { Authorization: `Bearer ${jwt.sign({ id: user._id, role }, process.env.JWT_SECRET)}` } };
};
const stored = () => { try { return fs.readdirSync(path.join(process.env.PRIVATE_DIR, 'dossiers')); } catch { return []; } };
const put = (auth, kind, file = JPEG) => {
    const req = request(app).post(`/api/dossiers/mine/documents/${kind}`).set(auth);
    return file ? req.attach('photo', file, 'photo.jpg') : req;
};
const mine = async (auth) => (await request(app).get('/api/dossiers/mine').set(auth)).body.dossier;
// Dossier complet, prêt à être envoyé.
const fill = async (auth) => {
    for (const kind of KINDS) await put(auth, kind);
    await request(app).patch('/api/dossiers/mine').set(auth).send({ vehicleType: 'tricycle', momo: MOMO });
};
// Dossier envoyé : renvoie son identifiant, celui que l'équipe utilise.
const submitted = async (collector) => {
    await fill(collector.auth);
    await request(app).post('/api/dossiers/mine/submit').set(collector.auth);
    return String((await Dossier.findOne({ user: collector.user._id }))._id);
};
const decide = (auth, id, body) => request(app).patch(`/api/dossiers/${id}`).set(auth).send(body);

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([User.init(), Dossier.init()]);
});

afterEach(async () => {
    await Promise.all([User.deleteMany({}), Dossier.deleteMany({}), MessageOutbox.deleteMany({})]);
    fs.rmSync(path.join(process.env.PRIVATE_DIR, 'dossiers'), { recursive: true, force: true });
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('dossier collecteur : dépôt', () => {
    it('réserve le dossier aux collecteurs connectés', async () => {
        const user = await makeUser();
        expect((await request(app).get('/api/dossiers/mine')).status).toBe(401);
        expect((await request(app).get('/api/dossiers/mine').set(user.auth)).status).toBe(403);
        expect((await put(user.auth, 'idFront')).status).toBe(403);
    });

    it('part d’un brouillon vide, sans rien créer en base', async () => {
        const { auth } = await makeUser('collector');
        const dossier = await mine(auth);
        expect(dossier).toMatchObject({ status: 'brouillon', vehicleType: null, momo: null, documents: { idFront: null, idBack: null, portrait: null, vehicle: null } });
        expect(dossier.missing).toEqual([...KINDS, 'vehicleType', 'momo']);
        expect(await Dossier.countDocuments()).toBe(0);
    });

    it('enregistre une photo dans l’espace privé, sans adresse publique', async () => {
        const { auth } = await makeUser('collector');
        const res = await put(auth, 'idFront');
        expect(res.status).toBe(201);
        expect(res.body.dossier.documents.idFront).toEqual({ at: expect.any(String) });
        expect(res.body.dossier.missing).not.toContain('idFront');
        // Ni la clé ni le chemin du fichier ne sortent de l'API.
        expect(JSON.stringify(res.body)).not.toMatch(/dossiers\/|\.jpg/);
        const [name] = stored();
        expect(name).toMatch(/^[0-9a-f]{32}\.jpg$/);
        // Le dossier statique /uploads ne sert pas l'espace privé.
        expect((await request(app).get(`/uploads/dossiers/${name}`)).status).toBe(404);
    });

    it('refuse un fichier qui n’est pas une image, un type inconnu et un envoi sans photo', async () => {
        const { auth } = await makeUser('collector');
        expect((await put(auth, 'idFront', Buffer.from('%PDF-1.7 faux document'))).status).toBe(400);
        expect((await put(auth, 'idFront', null)).status).toBe(400);
        expect((await put(auth, 'passeport')).status).toBe(404);
        expect(stored()).toHaveLength(0);
    });

    it('remplace une photo et supprime l’ancienne', async () => {
        const { auth } = await makeUser('collector');
        await put(auth, 'portrait');
        const [first] = stored();
        await put(auth, 'portrait', PNG);
        expect(stored()).toHaveLength(1);
        expect(stored()[0]).not.toBe(first);
        expect(stored()[0]).toMatch(/\.png$/);
    });

    it('ne montre une photo qu’à son propriétaire et à l’équipe', async () => {
        const owner = await makeUser('collector');
        const other = await makeUser('collector');
        const client = await makeUser();
        const staff = await makeUser('manager');
        const id = await submitted(owner);

        const own = await request(app).get('/api/dossiers/mine/documents/idFront').set(owner.auth);
        expect(own.status).toBe(200);
        expect(own.headers['content-type']).toBe('image/jpeg');
        expect(own.headers['cache-control']).toBe('private, no-store');
        expect(own.headers['x-content-type-options']).toBe('nosniff');
        expect(Buffer.compare(own.body, JPEG)).toBe(0);

        // Un autre collecteur n'a que son propre dossier, vide.
        expect((await request(app).get('/api/dossiers/mine/documents/idFront').set(other.auth)).status).toBe(404);
        expect((await request(app).get(`/api/dossiers/${id}/documents/idFront`).set(other.auth)).status).toBe(403);
        expect((await request(app).get(`/api/dossiers/${id}/documents/idFront`).set(client.auth)).status).toBe(403);
        expect((await request(app).get(`/api/dossiers/${id}/documents/idFront`)).status).toBe(401);

        const seen = await request(app).get(`/api/dossiers/${id}/documents/idFront`).set(staff.auth);
        expect(seen.status).toBe(200);
        expect(seen.headers['cache-control']).toBe('private, no-store');
        expect((await request(app).get(`/api/dossiers/${id}/documents/selfie`).set(staff.auth)).status).toBe(404);
    });

    it('enregistre le véhicule et le compte Mobile Money, numéro normalisé', async () => {
        const { auth } = await makeUser('collector');
        const res = await request(app).patch('/api/dossiers/mine').set(auth).send({ vehicleType: 'tricycle', momo: MOMO });
        expect(res.status).toBe(200);
        expect(res.body.dossier).toMatchObject({ vehicleType: 'tricycle', momo: { operator: 'mtn', number: '+237677000001', holder: 'Hervé Nkotto' } });
        expect(res.body.dossier.missing).toEqual(KINDS);

        expect((await request(app).patch('/api/dossiers/mine').set(auth).send({ vehicleType: 'avion' })).status).toBe(400);
        const bad = await request(app).patch('/api/dossiers/mine').set(auth).send({ momo: { ...MOMO, number: '12345' } });
        expect(bad.status).toBe(400);
        expect(bad.body.reason).toBe('number');
        expect((await request(app).patch('/api/dossiers/mine').set(auth).send({})).status).toBe(400);
    });

    it('n’envoie qu’un dossier complet, puis le verrouille', async () => {
        const { auth } = await makeUser('collector');
        await put(auth, 'idFront');
        const early = await request(app).post('/api/dossiers/mine/submit').set(auth);
        expect(early.status).toBe(400);
        expect(early.body).toMatchObject({ reason: 'incomplete', missing: ['idBack', 'portrait', 'vehicle', 'vehicleType', 'momo'] });

        await fill(auth);
        const sent = await request(app).post('/api/dossiers/mine/submit').set(auth);
        expect(sent.status).toBe(200);
        expect(sent.body.dossier).toMatchObject({ status: 'envoye', missing: [], submittedAt: expect.any(String) });

        // En cours de vérification : plus aucune modification.
        expect((await put(auth, 'idFront')).body.reason).toBe('locked');
        expect((await request(app).patch('/api/dossiers/mine').set(auth).send({ vehicleType: 'camion' })).status).toBe(409);
        expect((await request(app).post('/api/dossiers/mine/submit').set(auth)).status).toBe(409);
        expect(stored()).toHaveLength(4);
    });
});

describe('dossier collecteur : vérification par l’équipe', () => {
    it('liste les dossiers envoyés, jamais les brouillons', async () => {
        const staff = await makeUser('admin');
        const sender = await makeUser('collector');
        const drafting = await makeUser('collector');
        await put(drafting.auth, 'idFront');
        const id = await submitted(sender);

        expect((await request(app).get('/api/dossiers').set(sender.auth)).status).toBe(403);
        const res = await request(app).get('/api/dossiers').set(staff.auth);
        expect(res.status).toBe(200);
        expect(res.body.counts).toEqual({ envoye: 1, a_completer: 0, valide: 0, rejete: 0 });
        expect(res.body.dossiers).toHaveLength(1);
        expect(res.body.dossiers[0]).toMatchObject({
            id,
            status: 'envoye',
            vehicleType: 'tricycle',
            momo: { operator: 'mtn', number: '+237677000001', holder: 'Hervé Nkotto' },
            collector: { name: sender.user.name, phone: sender.user.phone, phoneVerified: false },
        });
        expect(JSON.stringify(res.body)).not.toMatch(/dossiers\/|\.jpg/);

        // Les photos d'un brouillon ne sont pas pour l'équipe.
        const draft = await Dossier.findOne({ user: drafting.user._id });
        expect((await request(app).get(`/api/dossiers/${draft._id}/documents/idFront`).set(staff.auth)).status).toBe(404);
        // Demander la file « brouillon » ne les montre pas davantage : on retombe sur les dossiers envoyés.
        expect((await request(app).get('/api/dossiers?status=brouillon').set(staff.auth)).body.dossiers.map((d) => d.id)).toEqual([id]);
    });

    it('valide un dossier : les missions s’ouvrent et le collecteur est prévenu', async () => {
        const staff = await makeUser('manager');
        const collector = await makeUser('collector');
        const id = await submitted(collector);
        expect((await request(app).get('/api/reports/missions').set(collector.auth)).status).toBe(403);

        const res = await decide(staff.auth, id, { decision: 'approve' });
        expect(res.status).toBe(200);
        expect(res.body.dossier).toEqual({ id, status: 'valide' });
        expect((await User.findById(collector.user._id)).collectorVerifiedAt).toBeInstanceOf(Date);
        expect((await request(app).get('/api/reports/missions').set(collector.auth)).status).toBe(200);
        expect((await mine(collector.auth)).status).toBe('valide');

        const [notice] = await MessageOutbox.find({ phone: collector.user.phone });
        expect(notice).toMatchObject({ kind: 'dossier', status: 'pending' });
        expect(notice.message).toMatch(/dossier collecteur est validé/);

        // Une seule décision par envoi.
        expect((await decide(staff.auth, id, { decision: 'reject', message: 'Finalement non.' })).status).toBe(409);
    });

    it('demande une correction : la photo signalée doit être refaite avant un nouvel envoi', async () => {
        const staff = await makeUser('manager');
        const collector = await makeUser('collector');
        const id = await submitted(collector);

        expect((await decide(staff.auth, id, { decision: 'request', documents: ['vehicle'] })).status).toBe(400);
        const res = await decide(staff.auth, id, { decision: 'request', documents: ['vehicle'], message: 'Envoyez une photo nette de la plaque.' });
        expect(res.body.dossier).toEqual({ id, status: 'a_completer' });

        const back = await mine(collector.auth);
        expect(back).toMatchObject({ status: 'a_completer', message: 'Envoyez une photo nette de la plaque.', missing: ['vehicle'] });
        expect(back.documents.vehicle.redo).toBe(true);
        expect(back.documents.idFront.redo).toBeUndefined();
        expect((await MessageOutbox.findOne({ phone: collector.user.phone })).message).toMatch(/à compléter/);

        // Sans nouvelle photo, le dossier ne repart pas.
        expect((await request(app).post('/api/dossiers/mine/submit').set(collector.auth)).body.reason).toBe('incomplete');
        await put(collector.auth, 'vehicle', PNG);
        const again = await request(app).post('/api/dossiers/mine/submit').set(collector.auth);
        expect(again.body.dossier).toMatchObject({ status: 'envoye', missing: [] });
        expect(again.body.dossier.message).toBeUndefined();
        expect(again.body.dossier.documents.vehicle.redo).toBeUndefined();
        expect(stored()).toHaveLength(4);
        expect((await request(app).get('/api/dossiers').set(staff.auth)).body.counts).toMatchObject({ envoye: 1, a_completer: 0 });
    });

    it('rejette un dossier avec un motif lu par le collecteur', async () => {
        const staff = await makeUser('manager');
        const collector = await makeUser('collector');
        const id = await submitted(collector);

        expect((await decide(staff.auth, id, { decision: 'reject' })).status).toBe(400);
        expect((await decide(staff.auth, id, { decision: 'reject', message: 'non' })).status).toBe(400);
        const res = await decide(staff.auth, id, { decision: 'reject', message: 'La pièce d’identité ne correspond pas au titulaire du compte.' });
        expect(res.body.dossier.status).toBe('rejete');

        expect(await mine(collector.auth)).toMatchObject({ status: 'rejete', message: 'La pièce d’identité ne correspond pas au titulaire du compte.' });
        expect((await User.findById(collector.user._id)).collectorVerifiedAt).toBeUndefined();
        expect((await request(app).get('/api/reports/missions').set(collector.auth)).status).toBe(403);
        expect((await put(collector.auth, 'idFront')).status).toBe(409);
        expect((await MessageOutbox.findOne({ phone: collector.user.phone })).message).toMatch(/n’a pas été retenu/);
    });

    it('réserve la décision à l’équipe et aux dossiers existants', async () => {
        const staff = await makeUser('manager');
        const collector = await makeUser('collector');
        const id = await submitted(collector);
        expect((await decide(collector.auth, id, { decision: 'approve' })).status).toBe(403);
        expect((await decide(staff.auth, id, { decision: 'approve', message: 'inutile' })).status).toBe(400);
        expect((await decide(staff.auth, id, { decision: 'autre' })).status).toBe(400);
        expect((await decide(staff.auth, new mongoose.Types.ObjectId(), { decision: 'approve' })).status).toBe(404);
        expect((await decide(staff.auth, 'pas-un-id', { decision: 'approve' })).status).toBe(404);
        expect((await User.findById(collector.user._id)).collectorVerifiedAt).toBeUndefined();
    });

    it('ne laisse rien déposer à un compte déjà validé', async () => {
        const collector = await makeUser('collector');
        await User.updateOne({ _id: collector.user._id }, { collectorVerifiedAt: new Date() });
        expect((await mine(collector.auth)).status).toBe('valide');
        expect((await put(collector.auth, 'idFront')).status).toBe(409);
        expect(await Dossier.countDocuments()).toBe(0);
    });
});
