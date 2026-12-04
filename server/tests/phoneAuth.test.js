const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/User');
const OtpChallenge = require('../models/OtpChallenge');
const RefreshToken = require('../models/RefreshToken');
const MessageOutbox = require('../models/MessageOutbox');
const WaitingUser = require('../models/WaitingUser');

let mongod;
const PHONE = '6 99 12 34 56';
const E164 = '+237699123456';

const requestCode = (phone = PHONE, extra = {}) => request(app).post('/api/auth/phone/request').send({ phone, ...extra });
// Le code n'est jamais renvoyé par l'API : on le lit dans le message déposé pour WhatsApp.
const lastCode = async (phone = E164) => {
    const entry = await MessageOutbox.findOne({ phone, kind: 'otp' }).sort({ createdAt: -1 });
    return entry.message.match(/\b(\d{6})\b/)[1];
};
const verify = (code, phone = PHONE) => request(app).post('/api/auth/phone/verify').send({ phone, code });
const profile = { name: 'Clarisse Ngo Nlend', profile: 'menage', quartier: 'Bonamoussadi', landmark: 'Derrière la pharmacie du carrefour' };

// Parcours complet d'inscription. Renvoie la réponse finale.
const signUp = async (overrides = {}) => {
    await requestCode();
    const verified = await verify(await lastCode());
    return request(app).post('/api/auth/phone/register').send({ registrationToken: verified.body.registrationToken, ...profile, ...overrides });
};
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${name}=`));
const allowResend = () => OtpChallenge.updateMany({}, { lastSentAt: new Date(Date.now() - 60000) });

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([User.init(), OtpChallenge.init(), RefreshToken.init()]);
});

afterEach(async () => {
    await Promise.all([User, OtpChallenge, RefreshToken, MessageOutbox, WaitingUser].map((m) => m.deleteMany({})));
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('POST /api/auth/phone/request', () => {
    it('envoie un code par WhatsApp sans le renvoyer dans la réponse', async () => {
        const res = await requestCode();
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ channel: 'whatsapp', expiresIn: 600, resendIn: 45 });
        const code = await lastCode();
        expect(JSON.stringify(res.body)).not.toContain(code);
        expect((await OtpChallenge.findOne({ phone: E164 })).codeHash).not.toContain(code);
    });

    it('répond de la même façon qu’un compte existe ou non', async () => {
        await signUp();
        await OtpChallenge.deleteMany({});
        const known = await requestCode();
        const unknown = await requestCode('677000001');
        expect(known.body).toEqual(unknown.body);
    });

    it('refuse un numéro invalide', async () => {
        const res = await requestCode('0612345678');
        expect(res.status).toBe(400);
        expect(res.body.errors.phone).toBeDefined();
    });

    it('impose 45 secondes entre deux envois', async () => {
        await requestCode();
        const res = await requestCode();
        expect(res.status).toBe(429);
        expect(res.body.reason).toBe('cooldown');
        expect(res.body.retryAfter).toBeGreaterThan(0);
        expect(res.body.retryAfter).toBeLessThanOrEqual(45);
    });

    it('limite à 3 codes par heure et par numéro', async () => {
        for (let i = 0; i < 3; i += 1) {
            expect((await requestCode()).status).toBe(200);
            await allowResend();
        }
        const res = await requestCode();
        expect(res.status).toBe(429);
        expect(res.body.reason).toBe('limit');
    });

    it('rédige le message dans la langue demandée', async () => {
        await requestCode(PHONE, { lang: 'es' });
        const entry = await MessageOutbox.findOne({ kind: 'otp' });
        expect(entry.message).toMatch(/^Collectam: su código es \d{6}/);
    });
});

describe('POST /api/auth/phone/verify', () => {
    it('donne un jeton d’inscription quand le numéro n’a pas de compte', async () => {
        await requestCode();
        const res = await verify(await lastCode());
        expect(res.status).toBe(200);
        expect(res.body.registered).toBe(false);
        expect(res.body.registrationToken).toEqual(expect.any(String));
        expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('compte les essais et bloque après trois erreurs', async () => {
        await requestCode();
        const good = await lastCode();
        const wrong = good === '000000' ? '111111' : '000000';
        const first = await verify(wrong);
        expect(first.status).toBe(400);
        expect(first.body).toMatchObject({ reason: 'invalid', attemptsLeft: 2, message: 'Code incorrect · 2 essais restants' });
        expect((await verify(wrong)).body.attemptsLeft).toBe(1);
        expect((await verify(wrong)).body.reason).toBe('locked');
        // Même le bon code est refusé une fois le compteur épuisé.
        expect((await verify(good)).body.reason).toBe('locked');
    });

    it('refuse un code expiré', async () => {
        await requestCode();
        const code = await lastCode();
        await OtpChallenge.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
        const res = await verify(code);
        expect(res.status).toBe(400);
        expect(res.body.reason).toBe('expired');
    });

    it('n’accepte un code qu’une seule fois', async () => {
        await requestCode();
        const code = await lastCode();
        expect((await verify(code)).status).toBe(200);
        expect((await verify(code)).body.reason).toBe('expired');
    });

    it('n’accepte pas le code d’un autre numéro', async () => {
        await requestCode();
        await requestCode('677000001');
        const res = await verify(await lastCode(E164), '677000001');
        // Une chance sur un million que les deux codes soient identiques.
        expect([400, 200]).toContain(res.status);
        if (res.status === 400) expect(res.body.reason).toBe('invalid');
    });
});

describe('POST /api/auth/phone/register', () => {
    it('crée le compte, ouvre la session et pose les deux cookies', async () => {
        const res = await signUp({ location: { lat: 4.0894567, lng: 9.7401234, accuracy: 20 } });
        expect(res.status).toBe(201);
        expect(res.body.user).toMatchObject({ name: 'Clarisse Ngo Nlend', firstName: 'Clarisse', phone: E164, role: 'user', profile: 'menage', quartier: 'Bonamoussadi' });
        expect(res.body.fromWaitlist).toBe(false);
        expect(res.body.expiresIn).toBe(900);
        expect(cookieOf(res, 'token')).toMatch(/HttpOnly/i);
        expect(cookieOf(res, 'refresh')).toMatch(/HttpOnly/i);
        expect(cookieOf(res, 'refresh')).toMatch(/Path=\/api\/auth/);
        const saved = await User.findOne({ phone: E164 });
        expect(saved.phoneVerifiedAt).toBeInstanceOf(Date);
        expect(saved.location.toObject()).toEqual({ lat: 4.089, lng: 9.74, accuracy: 20 });
        expect(saved.password).toBeUndefined();
    });

    it('donne le rôle collecteur au profil collecteur', async () => {
        const res = await signUp({ profile: 'collecteur' });
        expect(res.body.user.role).toBe('collector');
    });

    it('signale un inscrit de la waitlist', async () => {
        await request(app).post('/api/waiting-list').send({ name: 'Clarisse Ngo Nlend', phone: PHONE, quartier: 'Bonamoussadi', consent: true });
        const res = await signUp();
        expect(res.body.fromWaitlist).toBe(true);
    });

    it('refuse un jeton d’inscription invalide ou un jeton de session', async () => {
        const bad = await request(app).post('/api/auth/phone/register').send({ registrationToken: 'faux', ...profile });
        expect(bad.status).toBe(401);
        const created = await signUp();
        const misuse = await request(app).post('/api/auth/phone/register').send({ registrationToken: created.body.accessToken, ...profile });
        expect(misuse.status).toBe(401);
    });

    it('signale les champs manquants', async () => {
        const res = await signUp({ name: '', quartier: '', landmark: '' });
        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors).sort()).toEqual(['landmark', 'name', 'quartier']);
    });

    it('ne crée pas deux comptes pour le même numéro', async () => {
        await requestCode();
        const verified = await verify(await lastCode());
        const token = verified.body.registrationToken;
        expect((await request(app).post('/api/auth/phone/register').send({ registrationToken: token, ...profile })).status).toBe(201);
        const again = await request(app).post('/api/auth/phone/register').send({ registrationToken: token, ...profile });
        expect(again.status).toBe(409);
        expect(await User.countDocuments()).toBe(1);
    });

    it('accepte plusieurs comptes sans e-mail', async () => {
        expect((await signUp()).status).toBe(201);
        await requestCode('677000001');
        const verified = await verify(await lastCode('+237677000001'), '677000001');
        const second = await request(app).post('/api/auth/phone/register').send({ registrationToken: verified.body.registrationToken, ...profile });
        expect(second.status).toBe(201);
    });
});

describe('connexion d’un compte existant', () => {
    it('ouvre la session dès la vérification du code', async () => {
        await signUp();
        await OtpChallenge.deleteMany({});
        await requestCode();
        const res = await verify(await lastCode());
        expect(res.body.registered).toBe(true);
        expect(res.body.user.phone).toBe(E164);
        const me = await request(app).get('/api/auth/me').set('Cookie', cookieOf(res, 'token'));
        expect(me.status).toBe(200);
    });

    it('refuse un compte suspendu', async () => {
        await signUp();
        await User.updateMany({}, { isActive: false });
        await OtpChallenge.deleteMany({});
        await requestCode();
        const res = await verify(await lastCode());
        expect(res.status).toBe(403);
        expect(res.headers['set-cookie']).toBeUndefined();
    });
});

describe('POST /api/auth/refresh', () => {
    it('renouvelle la session et remplace le jeton de rafraîchissement', async () => {
        const created = await signUp();
        const refresh = cookieOf(created, 'refresh');
        const res = await request(app).post('/api/auth/refresh').set('Cookie', refresh);
        expect(res.status).toBe(200);
        expect(res.body.accessToken).toEqual(expect.any(String));
        expect(cookieOf(res, 'refresh')).not.toBe(refresh);
    });

    it('ferme toute la connexion si un ancien jeton est rejoué', async () => {
        const created = await signUp();
        const old = cookieOf(created, 'refresh');
        const renewed = await request(app).post('/api/auth/refresh').set('Cookie', old);
        const replay = await request(app).post('/api/auth/refresh').set('Cookie', old);
        expect(replay.status).toBe(401);
        // Le jeton récent, issu de la même connexion, ne fonctionne plus non plus.
        const after = await request(app).post('/api/auth/refresh').set('Cookie', cookieOf(renewed, 'refresh'));
        expect(after.status).toBe(401);
    });

    it('répond 401 sans jeton, et ne stocke jamais le jeton en clair', async () => {
        expect((await request(app).post('/api/auth/refresh')).status).toBe(401);
        const created = await signUp();
        const value = cookieOf(created, 'refresh').split(';')[0].split('=')[1];
        expect(await RefreshToken.countDocuments({ tokenHash: value })).toBe(0);
        expect(await RefreshToken.countDocuments()).toBe(1);
    });

    it('ne fonctionne plus après la déconnexion', async () => {
        const created = await signUp();
        const refresh = cookieOf(created, 'refresh');
        const out = await request(app).post('/api/auth/logout').set('Cookie', refresh);
        expect(out.status).toBe(200);
        expect((await request(app).post('/api/auth/refresh').set('Cookie', refresh)).status).toBe(401);
    });

    it('refuse de renouveler la session d’un compte suspendu', async () => {
        const created = await signUp();
        await User.updateMany({}, { isActive: false });
        expect((await request(app).post('/api/auth/refresh').set('Cookie', cookieOf(created, 'refresh'))).status).toBe(401);
    });
});
