const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/User');
const authService = require('../services/authService');

let mongod;

const validUser = {
    firstName: 'Aïcha',
    lastName: 'Mbarga',
    name: 'Aïcha Mbarga',
    username: 'aicha.mbarga',
    email: 'aicha@example.com',
    phone: '+237650000001',
    password: 'motdepasse-solide',
    type: 'domestique',
};

// Inscrit un utilisateur et renvoie l'OTP stocké en base.
const registerUser = async (overrides = {}) => {
    const body = { ...validUser, ...overrides };
    const res = await request(app).post('/api/auth/register').send(body);
    const user = await User.findOne({ email: body.email });
    return { res, body, otp: user && user.otp ? user.otp.code : undefined };
};

// Inscrit, valide l'OTP, puis connecte. Renvoie le cookie de session.
const registerAndLogin = async () => {
    const { body, otp } = await registerUser();
    await request(app).post('/api/auth/verify-otp').send({ identifier: body.email, otp });
    const res = await request(app).post('/api/auth/login').send({ identifier: body.email, password: body.password });
    return { res, cookie: res.headers['set-cookie'] };
};

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await User.init(); // construit les index uniques
});

afterEach(async () => {
    await User.deleteMany({});
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

describe('POST /api/auth/register', () => {
    it('crée le compte, hache le mot de passe et génère un OTP', async () => {
        const { res, otp } = await registerUser();
        expect(res.status).toBe(201);

        const user = await User.findOne({ email: validUser.email }).select('+password');
        expect(user).not.toBeNull();
        expect(user.firstName).toBe(validUser.firstName);
        expect(user.type).toBe('domestique');
        expect(user.role).toBe('user');
        expect(user.password).not.toBe(validUser.password);
        expect(otp).toMatch(/^\d{6}$/);
    });

    it('refuse un corps invalide (400)', async () => {
        const res = await request(app).post('/api/auth/register').send({ ...validUser, password: 'court' });
        expect(res.status).toBe(400);
        expect(await User.countDocuments()).toBe(0);
    });

    it('refuse un email, un nom d’utilisateur ou un téléphone déjà pris (409)', async () => {
        await registerUser();
        const other = { username: 'autre.nom', email: 'autre@example.com', phone: '+237650000002' };

        const sameEmail = await registerUser({ ...other, email: validUser.email });
        const sameUsername = await registerUser({ ...other, username: validUser.username });
        const samePhone = await registerUser({ ...other, phone: validUser.phone });

        expect(sameEmail.res.status).toBe(409);
        expect(sameUsername.res.status).toBe(409);
        expect(samePhone.res.status).toBe(409);
        expect(await User.countDocuments()).toBe(1);
    });
});

describe('POST /api/auth/verify-otp', () => {
    it('valide l’OTP reçu à l’inscription avec { otp, identifier }', async () => {
        const { body, otp } = await registerUser();
        const res = await request(app).post('/api/auth/verify-otp').send({ identifier: body.email, otp });
        expect(res.status).toBe(200);
        const user = await User.findOne({ email: body.email });
        expect(user.otp && user.otp.code).toBeFalsy();
    });

    it('refuse un mauvais OTP (400)', async () => {
        const { body, otp } = await registerUser();
        const wrong = otp === '000000' ? '111111' : '000000';
        const res = await request(app).post('/api/auth/verify-otp').send({ identifier: body.email, otp: wrong });
        expect(res.status).toBe(400);
    });
});

describe('POST /api/auth/login', () => {
    it('refuse la connexion tant que l’OTP n’est pas validé (403)', async () => {
        const { body } = await registerUser();
        const res = await request(app).post('/api/auth/login').send({ identifier: body.email, password: body.password });
        expect(res.status).toBe(403);
    });

    it('connecte l’utilisateur et pose un cookie httpOnly', async () => {
        const { res, cookie } = await registerAndLogin();
        expect(res.status).toBe(200);
        expect(res.body.user.email).toBe(validUser.email);
        expect(res.body.user.password).toBeUndefined();
        expect(cookie).toBeDefined();
        expect(cookie[0]).toMatch(/^token=/);
        expect(cookie[0]).toMatch(/HttpOnly/i);
    });

    it('accepte le nom d’utilisateur ou le téléphone comme identifiant', async () => {
        await registerAndLogin();
        const byUsername = await request(app).post('/api/auth/login').send({ username: validUser.username, password: validUser.password });
        const byPhone = await request(app).post('/api/auth/login').send({ phone: validUser.phone, password: validUser.password });
        expect(byUsername.status).toBe(200);
        expect(byPhone.status).toBe(200);
    });

    it('refuse un mauvais mot de passe ou un compte inconnu avec la même réponse (401)', async () => {
        await registerAndLogin();
        const wrongPassword = await request(app).post('/api/auth/login').send({ identifier: validUser.email, password: 'mauvais-mot-de-passe' });
        const unknown = await request(app).post('/api/auth/login').send({ identifier: 'inconnu@example.com', password: validUser.password });
        expect(wrongPassword.status).toBe(401);
        expect(unknown.status).toBe(401);
        expect(wrongPassword.body).toEqual(unknown.body);
        expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    });
});

describe('Routes protégées (GET /api/auth/me)', () => {
    it('accepte le cookie de session posé par la connexion', async () => {
        const { cookie } = await registerAndLogin();
        const res = await request(app).get('/api/auth/me').set('Cookie', cookie);
        expect(res.status).toBe(200);
        expect(res.body.user.username).toBe(validUser.username);
    });

    it('accepte aussi l’en-tête Authorization: Bearer', async () => {
        await registerAndLogin();
        const user = await User.findOne({ email: validUser.email });
        const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${authService.generateToken(user)}`);
        expect(res.status).toBe(200);
    });

    it('refuse une requête sans jeton (401)', async () => {
        const res = await request(app).get('/api/auth/me');
        expect(res.status).toBe(401);
    });

    it('refuse un jeton mal formé (401)', async () => {
        const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer pas-un-jeton');
        expect(res.status).toBe(401);
    });

    it('refuse un jeton signé avec un autre secret, dont l’ancien secret par défaut (401)', async () => {
        await registerAndLogin();
        const user = await User.findOne({ email: validUser.email });
        for (const secret of ['supersecretkey', 'un-autre-secret']) {
            const forged = jwt.sign({ id: user._id, role: 'admin' }, secret, { expiresIn: '1h' });
            const res = await request(app).get('/api/auth/me').set('Cookie', [`token=${forged}`]);
            expect(res.status).toBe(401);
        }
    });

    it('refuse un jeton expiré (401)', async () => {
        await registerAndLogin();
        const user = await User.findOne({ email: validUser.email });
        const expired = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: -10 });
        const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
        expect(res.status).toBe(401);
    });

    it('refuse un jeton d’étape, même signé pour un compte qui existe (401)', async () => {
        await registerAndLogin();
        const user = await User.findOne({ email: validUser.email });
        const id = String(user._id);
        const stepTokens = [
            { id, purpose: '2fa', remember: true },
            { id, phone: user.phone, purpose: 'register' },
            { id, role: 'admin', purpose: 'autre-etape' },
        ].map((payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: 600 }));
        for (const token of stepTokens) {
            const bearer = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
            expect(bearer.status).toBe(401);
            const cookie = await request(app).get('/api/auth/me').set('Cookie', [`token=${token}`]);
            expect(cookie.status).toBe(401);
        }
    });

    it('refuse un jeton signé qui ne désigne aucun compte (401)', async () => {
        await registerAndLogin();
        const anonymous = jwt.sign({ role: 'admin' }, process.env.JWT_SECRET, { expiresIn: 600 });
        const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${anonymous}`);
        expect(res.status).toBe(401);
    });

    it('refuse un jeton valide dont l’utilisateur n’existe plus (401)', async () => {
        const ghost = authService.generateToken({ _id: new mongoose.Types.ObjectId(), role: 'user' });
        const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${ghost}`);
        expect(res.status).toBe(401);
    });

    it('applique les rôles : un usager ne peut pas créer de véhicule (403)', async () => {
        const { cookie } = await registerAndLogin();
        const res = await request(app).post('/api/vehicles').set('Cookie', cookie).send({});
        expect(res.status).toBe(403);
    });
});

describe('Réinitialisation du mot de passe', () => {
    it('répond de la même façon que le compte existe ou non', async () => {
        await registerAndLogin();
        const known = await request(app).post('/api/auth/request-password-reset').send({ identifier: validUser.email });
        const unknown = await request(app).post('/api/auth/request-password-reset').send({ identifier: 'inconnu@example.com' });
        expect(known.status).toBe(200);
        expect(unknown.status).toBe(200);
        expect(known.body).toEqual(unknown.body);
    });

    it('change le mot de passe avec un OTP valide', async () => {
        await registerAndLogin();
        await request(app).post('/api/auth/request-password-reset').send({ identifier: validUser.email });
        const { otp } = await User.findOne({ email: validUser.email });
        const nouveau = 'nouveau-mot-de-passe';

        const check = await request(app).post('/api/auth/verify-reset-otp').send({ identifier: validUser.email, otp: otp.code });
        expect(check.status).toBe(200);

        const update = await request(app).post('/api/auth/update-password').send({ identifier: validUser.email, otp: otp.code, password: nouveau });
        expect(update.status).toBe(200);

        const oldLogin = await request(app).post('/api/auth/login').send({ identifier: validUser.email, password: validUser.password });
        const newLogin = await request(app).post('/api/auth/login').send({ identifier: validUser.email, password: nouveau });
        expect(oldLogin.status).toBe(401);
        expect(newLogin.status).toBe(200);
    });
});

describe('Configuration', () => {
    it('refuse de démarrer sans JWT_SECRET', () => {
        const saved = process.env.JWT_SECRET;
        jest.resetModules();
        process.env.JWT_SECRET = '';
        try {
            expect(() => require('../config/env')).toThrow(/JWT_SECRET/);
        } finally {
            process.env.JWT_SECRET = saved;
            jest.resetModules();
        }
    });
});
