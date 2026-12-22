const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/User');
const OtpChallenge = require('../models/OtpChallenge');
const RefreshToken = require('../models/RefreshToken');
const TrustedDevice = require('../models/TrustedDevice');
const MessageOutbox = require('../models/MessageOutbox');

let mongod;
const PHONE = '6 99 12 34 56';
const E164 = '+237699123456';
const PASSWORD = 'collecte-Douala-2026';

const createPro = (overrides = {}) => User.create({ name: 'Flore Ngo', firstName: 'Flore', phone: E164, password: PASSWORD, role: 'admin', ...overrides });
const login = (body = {}, cookie) => {
    const req = request(app).post('/api/auth/web/login');
    if (cookie) req.set('Cookie', cookie);
    return req.send({ phone: PHONE, password: PASSWORD, ...body });
};
const lastCode = async () => (await MessageOutbox.findOne({ phone: E164, kind: 'otp' }).sort({ createdAt: -1 })).message.match(/\b(\d{6})\b/)[1];
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${name}=`));
const allowResend = () => OtpChallenge.updateMany({}, { lastSentAt: new Date(Date.now() - 60000) });
// Connexion complète en deux étapes. Renvoie la réponse de la seconde étape.
const signIn = async (verifyBody = {}, loginBody = {}) => {
    const first = await login(loginBody);
    return request(app).post('/api/auth/web/verify').send({ challengeToken: first.body.challengeToken, code: await lastCode(), ...verifyBody });
};

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([User.init(), OtpChallenge.init(), RefreshToken.init(), TrustedDevice.init()]);
});

afterEach(async () => {
    await Promise.all([User, OtpChallenge, RefreshToken, TrustedDevice, MessageOutbox].map((m) => m.deleteMany({})));
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('POST /api/auth/web/login', () => {
    it('demande la seconde étape sans ouvrir de session', async () => {
        await createPro();
        const res = await login();
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ twoFactor: true, maskedPhone: '+237 6 •• •• •• 56', resendIn: 45 });
        expect(res.body.challengeToken).toEqual(expect.any(String));
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(await lastCode()).toMatch(/^\d{6}$/);
    });

    it('le jeton de seconde étape n’ouvre aucune route protégée', async () => {
        await createPro();
        const { challengeToken } = (await login()).body;
        for (const path of ['/api/auth/me', '/api/dossiers']) {
            const bearer = await request(app).get(path).set('Authorization', `Bearer ${challengeToken}`);
            expect(bearer.status).toBe(401);
            const cookie = await request(app).get(path).set('Cookie', [`token=${challengeToken}`]);
            expect(cookie.status).toBe(401);
        }
        // Il sert toujours à ce pour quoi il est émis : terminer la connexion avec le code.
        const verified = await request(app).post('/api/auth/web/verify').send({ challengeToken, code: await lastCode() });
        expect(verified.status).toBe(200);
        const me = await request(app).get('/api/auth/me').set('Cookie', cookieOf(verified, 'token'));
        expect(me.status).toBe(200);
    });

    it('répond de la même façon pour un mauvais mot de passe, un numéro inconnu et un compte sans mot de passe', async () => {
        await createPro();
        await User.create({ name: 'Clarisse Ngo', phone: '+237677000001', profile: 'menage' });
        const wrong = await login({ password: 'mauvais-mot-de-passe-1' });
        const unknown = await login({ phone: '655000002' });
        const noPassword = await login({ phone: '677000001' });
        for (const res of [wrong, unknown, noPassword]) {
            expect(res.status).toBe(401);
            expect(res.body).toEqual({ message: 'Numéro ou mot de passe incorrect.', reason: 'credentials' });
        }
        expect(await MessageOutbox.countDocuments()).toBe(0);
    });

    it('verrouille le compte 15 minutes après cinq échecs', async () => {
        await createPro();
        for (let i = 0; i < 5; i += 1) expect((await login({ password: 'mauvais-mot-de-passe-1' })).status).toBe(401);
        const res = await login();
        expect(res.status).toBe(429);
        expect(res.body.reason).toBe('locked');
        expect(res.body.retryAfter).toBeGreaterThan(14 * 60);
    });

    it('remet le compteur d’échecs à zéro après une connexion réussie', async () => {
        await createPro();
        for (let i = 0; i < 4; i += 1) await login({ password: 'mauvais-mot-de-passe-1' });
        expect((await login()).status).toBe(200);
        expect((await User.findOne({ phone: E164 })).loginFailures).toBe(0);
    });

    it('refuse un compte suspendu', async () => {
        await createPro({ isActive: false });
        expect((await login()).status).toBe(403);
    });
});

describe('POST /api/auth/web/verify', () => {
    it('ouvre la session avec le bon code', async () => {
        await createPro();
        const res = await signIn();
        expect(res.status).toBe(200);
        expect(res.body.user).toMatchObject({ name: 'Flore Ngo', role: 'admin', phone: E164 });
        expect(JSON.stringify(res.body)).not.toMatch(/password/i);
        const me = await request(app).get('/api/auth/me').set('Cookie', cookieOf(res, 'token'));
        expect(me.status).toBe(200);
    });

    it('sans « Rester connecté », pose des cookies de session et un jeton de 12 heures', async () => {
        await createPro();
        const res = await signIn();
        expect(cookieOf(res, 'refresh')).not.toMatch(/Max-Age|Expires/i);
        const token = await RefreshToken.findOne({});
        expect((token.expiresAt - Date.now()) / 3600000).toBeLessThanOrEqual(12);
        // La persistance choisie est conservée au renouvellement.
        const renewed = await request(app).post('/api/auth/refresh').set('Cookie', cookieOf(res, 'refresh'));
        expect(cookieOf(renewed, 'refresh')).not.toMatch(/Max-Age|Expires/i);
    });

    it('avec « Rester connecté », pose des cookies de 30 jours', async () => {
        await createPro();
        const res = await signIn({}, { remember: true });
        expect(cookieOf(res, 'refresh')).toMatch(/Max-Age=2592000/);
    });

    it('refuse un mauvais code et un jeton de connexion invalide', async () => {
        await createPro();
        const first = await login();
        const good = await lastCode();
        const wrong = await request(app).post('/api/auth/web/verify').send({ challengeToken: first.body.challengeToken, code: good === '000000' ? '111111' : '000000' });
        expect(wrong.status).toBe(400);
        expect(wrong.body).toMatchObject({ reason: 'invalid', attemptsLeft: 2 });
        const forged = await request(app).post('/api/auth/web/verify').send({ challengeToken: 'faux', code: good });
        expect(forged.status).toBe(401);
    });

    it('n’accepte pas un jeton de session à la place du jeton de connexion', async () => {
        await createPro();
        const session = await signIn();
        const access = cookieOf(session, 'token').split(';')[0].split('=')[1];
        await allowResend();
        await login();
        const res = await request(app).post('/api/auth/web/verify').send({ challengeToken: access, code: await lastCode() });
        expect(res.status).toBe(401);
    });
});

describe('appareil de confiance', () => {
    it('dispense du code à la connexion suivante', async () => {
        await createPro();
        const first = await signIn({ trustDevice: true });
        const trusted = cookieOf(first, 'trusted');
        expect(trusted).toMatch(/HttpOnly/i);
        expect(trusted).toMatch(/Max-Age=2592000/);
        const again = await login({}, trusted);
        expect(again.body.twoFactor).toBe(false);
        expect(again.body.user.name).toBe('Flore Ngo');
        expect(cookieOf(again, 'token')).toBeDefined();
    });

    it('ne dispense pas du mot de passe, ni un autre compte', async () => {
        await createPro();
        await createPro({ phone: '+237677000001', name: 'Arnaud Essomba' });
        const first = await signIn({ trustDevice: true });
        const trusted = cookieOf(first, 'trusted');
        expect((await login({ password: 'mauvais-mot-de-passe-1' }, trusted)).status).toBe(401);
        const other = await login({ phone: '677000001' }, trusted);
        expect(other.body.twoFactor).toBe(true);
    });
});

describe('POST /api/auth/web/resend', () => {
    it('renvoie un code après le délai, et le refuse avant', async () => {
        await createPro();
        const first = await login();
        const early = await request(app).post('/api/auth/web/resend').send({ challengeToken: first.body.challengeToken });
        expect(early.status).toBe(429);
        await allowResend();
        const later = await request(app).post('/api/auth/web/resend').send({ challengeToken: first.body.challengeToken });
        expect(later.status).toBe(200);
        expect(await MessageOutbox.countDocuments({ kind: 'otp' })).toBe(2);
    });
});

describe('mot de passe oublié', () => {
    const requestReset = (phone = PHONE) => request(app).post('/api/auth/web/password/request').send({ phone });
    const reset = (body) => request(app).post('/api/auth/web/password/reset').send({ phone: PHONE, ...body });
    const NEW = 'nouveau-secret-2027';

    it('répond de la même façon qu’un compte existe ou non, et n’envoie un code que s’il existe', async () => {
        await createPro();
        const known = await requestReset();
        const unknown = await requestReset('655000002');
        expect(known.status).toBe(200);
        expect(Object.keys(known.body)).toEqual(Object.keys(unknown.body));
        expect(await MessageOutbox.countDocuments({ phone: E164 })).toBe(1);
        expect(await MessageOutbox.countDocuments({ phone: '+237655000002' })).toBe(0);
    });

    it('change le mot de passe, connecte, et ferme les autres sessions', async () => {
        await createPro();
        const old = await signIn({ trustDevice: true });
        await OtpChallenge.deleteMany({});
        await requestReset();
        const res = await reset({ code: await lastCode(), password: NEW });
        expect(res.status).toBe(200);
        expect(res.body.user.name).toBe('Flore Ngo');
        expect(cookieOf(res, 'token')).toBeDefined();
        // L'ancienne session et l'appareil de confiance ne valent plus rien.
        expect((await request(app).post('/api/auth/refresh').set('Cookie', cookieOf(old, 'refresh'))).status).toBe(401);
        expect(await TrustedDevice.countDocuments()).toBe(0);
        // L'ancien mot de passe ne fonctionne plus, le nouveau si.
        await OtpChallenge.deleteMany({});
        expect((await login()).status).toBe(401);
        expect((await login({ password: NEW })).status).toBe(200);
    });

    it('refuse un mot de passe trop court ou sans chiffre, sans consommer le code', async () => {
        await createPro();
        await requestReset();
        const code = await lastCode();
        const short = await reset({ code, password: 'court1' });
        expect(short.status).toBe(400);
        expect(short.body).toMatchObject({ reason: 'password', rules: ['length'] });
        const noDigit = await reset({ code, password: 'sans-aucun-chiffre' });
        expect(noDigit.body.rules).toEqual(['mix']);
        expect((await reset({ code, password: NEW })).status).toBe(200);
    });

    it('refuse le mot de passe actuel et les précédents', async () => {
        await createPro();
        await requestReset();
        const same = await reset({ code: await lastCode(), password: PASSWORD });
        expect(same.body).toMatchObject({ reason: 'password', rules: ['reused'] });
        expect((await reset({ code: await lastCode(), password: NEW })).status).toBe(200);
        // Retour au tout premier mot de passe : toujours refusé.
        await OtpChallenge.deleteMany({});
        await requestReset();
        const back = await reset({ code: await lastCode(), password: PASSWORD });
        expect(back.body.rules).toEqual(['reused']);
    });

    it('refuse un mauvais code', async () => {
        await createPro();
        await requestReset();
        const good = await lastCode();
        const res = await reset({ code: good === '000000' ? '111111' : '000000', password: NEW });
        expect(res.status).toBe(400);
        expect(res.body.reason).toBe('invalid');
        expect((await login()).status).toBe(200);
    });

    it('lève le verrou du compte', async () => {
        await createPro();
        for (let i = 0; i < 5; i += 1) await login({ password: 'mauvais-mot-de-passe-1' });
        await requestReset();
        expect((await reset({ code: await lastCode(), password: NEW })).status).toBe(200);
        await OtpChallenge.deleteMany({});
        expect((await login({ password: NEW })).status).toBe(200);
    });
});
