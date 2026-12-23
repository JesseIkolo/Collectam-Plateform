const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const config = require('../config/env');
const rateLimits = require('../middlewares/rateLimits');
const authService = require('../services/authService');
const User = require('../models/User');

const { LIMITS, by, clientKey } = rateLimits;
const tokenFor = (id = new mongoose.Types.ObjectId()) => authService.generateToken({ _id: id, role: 'user' });
const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const limitOf = (res) => Number(res.headers['ratelimit-limit']);

// Petite application avec un jeu de limiteurs neuf : chaque test part de compteurs à zéro.
const mini = (limits, { trustProxy = false } = {}) => {
    const limiters = rateLimits.create(limits);
    const server = express();
    server.set('trust proxy', trustProxy);
    server.use(express.json());
    server.use(limiters.api);
    server.get('/ok', (req, res) => res.json({ ok: true }));
    server.post('/code', limiters.sendCode(by.phone), (req, res) => res.json({ sent: true }));
    const verdict = (req, res) => res.status(req.body.good ? 200 : 401).json({});
    server.post('/secret', limiters.checkSecret(by.phone), verdict);
    server.post('/challenge', limiters.checkSecret(by.challenge), verdict);
    const signedIn = (req, res, next) => { req.user = { _id: req.headers['x-account'] }; next(); };
    server.post('/photo', signedIn, limiters.upload, (req, res) => res.status(201).json({}));
    return server;
};
const times = async (n, send) => {
    const statuses = [];
    for (let i = 0; i < n; i += 1) statuses.push((await send(i)).status);
    return statuses;
};

describe('adresse comptée', () => {
    test('une adresse IPv4 compte pour elle-même, y compris écrite en IPv6', () => {
        expect(clientKey('41.202.219.10')).toBe('41.202.219.10');
        expect(clientKey('::ffff:41.202.219.10')).toBe('41.202.219.10');
    });

    test('les adresses IPv6 d’un même bloc /64 partagent un compteur', () => {
        expect(clientKey('2001:db8:abcd:12:1:2:3:4')).toBe('2001:db8:abcd:12::/64');
        expect(clientKey('2001:db8:abcd:12::9')).toBe('2001:db8:abcd:12::/64');
        expect(clientKey('2001:db8:abcd:13::9')).not.toBe(clientKey('2001:db8:abcd:12::9'));
        expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
        expect(clientKey('fe80::1%lo0')).toBe('fe80:0:0:0::/64');
    });

    test('une adresse absente ne fait pas tomber le limiteur', () => {
        expect(clientKey(undefined)).toBe('inconnue');
        expect(clientKey('')).toBe('inconnue');
    });
});

describe('garde-fou général', () => {
    test('sans connexion : compte par adresse, puis refuse avec un 429 lisible', async () => {
        const server = mini({ apiByAddress: 3 });
        expect(await times(3, () => request(server).get('/ok'))).toEqual([200, 200, 200]);
        const res = await request(server).get('/ok');
        expect(res.status).toBe(429);
        expect(res.body.reason).toBe('rate');
        expect(res.body.message).toMatch(/Trop de requêtes/);
        expect(res.body.retryAfter).toBeGreaterThan(0);
        expect(res.body.retryAfter).toBeLessThanOrEqual(rateLimits.WINDOW_MS / 1000);
        expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
        expect(limitOf(res)).toBe(3);
    });

    test('connecté : chaque compte a son compteur, même depuis une seule adresse', async () => {
        const server = mini({ apiByAddress: 3, apiByAccount: 2 });
        const [alice, bruno] = [tokenFor(), tokenFor()];
        const first = await request(server).get('/ok').set(bearer(alice));
        expect(limitOf(first)).toBe(2);
        expect(await times(2, () => request(server).get('/ok').set(bearer(alice)))).toEqual([200, 429]);
        // Le compte voisin et les visiteurs sans compte ne sont pas touchés.
        expect((await request(server).get('/ok').set(bearer(bruno))).status).toBe(200);
        expect((await request(server).get('/ok')).status).toBe(200);
    });

    test('un jeton falsifié, expiré ou d’étape ne donne pas de compteur personnel', async () => {
        const server = mini({ apiByAddress: 5, apiByAccount: 2 });
        const id = String(new mongoose.Types.ObjectId());
        const forged = jwt.sign({ id }, 'x'.repeat(40));
        const expired = jwt.sign({ id }, config.jwtSecret, { expiresIn: -10 });
        const challenge = jwt.sign({ id, purpose: '2fa' }, config.jwtSecret, { expiresIn: 600 });
        const registration = jwt.sign({ phone: '+237699123456', purpose: 'register' }, config.jwtSecret, { expiresIn: 600 });
        for (const token of ['nimporte-quoi', forged, expired, challenge, registration]) {
            expect(limitOf(await request(server).get('/ok').set(bearer(token)))).toBe(5);
        }
        // Les cinq requêtes ont compté pour l'adresse.
        expect((await request(server).get('/ok')).status).toBe(429);
    });
});

describe('routes sensibles', () => {
    test('envoi de code : toutes les demandes comptent, par numéro', async () => {
        const server = mini({ sendCode: 2 });
        const ask = (phone) => request(server).post('/code').send({ phone });
        expect(await times(3, () => ask('699123456'))).toEqual([200, 200, 429]);
        // Le même numéro écrit autrement compte avec lui.
        const res = await ask('+237 6 99 12 34 56');
        expect(res.status).toBe(429);
        expect(res.body).toMatchObject({ reason: 'rate' });
        expect(res.body.message).toMatch(/codes demandés pour ce numéro/);
        // Un autre numéro, depuis la même adresse, passe.
        expect((await ask('677000001')).status).toBe(200);
        // Le reste de l'API répond toujours.
        expect((await request(server).get('/ok')).status).toBe(200);
    });

    test('envoi de code : une adresse partagée par beaucoup d’abonnés n’est pas bloquée', async () => {
        const server = mini({ sendCode: 2, sendCodeByAddress: 50 });
        // Trente personnes derrière le même NAT, deux demandes chacune.
        const statuses = await times(60, (i) => request(server).post('/code').send({ phone: `6770000${String(Math.floor(i / 2)).padStart(2, '0')}` }));
        expect(statuses.slice(0, 50)).not.toContain(429);
        // Au-delà du plafond large, l'adresse attend : un robot qui change de numéro à chaque fois s'arrête là.
        expect(statuses.slice(50)).toEqual(Array(10).fill(429));
        const res = await request(server).post('/code').send({ phone: '690000000' });
        expect(res.body.message).toMatch(/depuis cette connexion/);
    });

    test('code ou mot de passe : seuls les échecs comptent', async () => {
        const server = mini({ checkSecret: 2 });
        const attempt = (good) => request(server).post('/secret').send({ good, phone: '699123456' });
        expect(await times(5, () => attempt(true))).toEqual([200, 200, 200, 200, 200]);
        expect(await times(2, () => attempt(false))).toEqual([401, 401]);
        // Limite atteinte : même le bon secret attend la fin de la fenêtre.
        const res = await attempt(true);
        expect(res.status).toBe(429);
        expect(res.body.message).toMatch(/essais pour ce compte/);
        // Un jeton de défi compte pour lui-même, haché.
        const challenge = (token) => request(server).post('/challenge').send({ challengeToken: token });
        expect(await times(3, () => challenge('jeton-a'))).toEqual([401, 401, 429]);
        expect((await challenge('jeton-b')).status).toBe(401);
    });

    test('cible : le champ que la route utilise, et lui seul', () => {
        expect(by.phone({ phone: '6 99 12 34 56', identifier: 'leurre' })).toBe(by.phone({ phone: '+237699123456' }));
        expect(by.phone({ identifier: 'aline' })).toBeNull();
        expect(by.phone({ phone: 42 })).toBeNull();
        expect(by.challenge({ challengeToken: 'secret-jeton', phone: '699123456' })).toBe(by.challenge({ challengeToken: 'secret-jeton' }));
        expect(by.challenge({ challengeToken: 'secret-jeton' })).not.toContain('secret-jeton');
        expect(by.challenge({ phone: '699123456' })).toBeNull();
        // Même ordre que la recherche de compte : identifier, puis username, puis phone.
        expect(by.login({ identifier: 'Aline@Example.com', username: 'x', phone: '699123456' })).toBe('identifiant:aline@example.com');
        expect(by.login({ username: 'aline', phone: '699123456' })).toBe('identifiant:aline');
        expect(by.login({ identifier: '699123456' })).toBe(by.phone({ phone: '+237 6 99 12 34 56' }));
        expect(by.login({})).toBeNull();
    });

    test('une route sans cible déclarée est refusée au démarrage', () => {
        const limiters = rateLimits.create();
        expect(() => limiters.checkSecret()).toThrow(/ce que la route vise/);
        expect(() => limiters.sendCode({}, {}, () => {})).toThrow(/ce que la route vise/);
    });

    test('envoi de photos : compte par compte', async () => {
        const server = mini({ upload: 2 });
        const send = (account) => request(server).post('/photo').set('x-account', account);
        expect(await times(3, () => send('aline'))).toEqual([201, 201, 429]);
        expect((await send('ibrahim')).status).toBe(201);
    });
});

describe('derrière un proxy', () => {
    const from = (server, ip) => request(server).get('/ok').set('X-Forwarded-For', ip);

    test('avec TRUST_PROXY, chaque visiteur a son compteur', async () => {
        const server = mini({ apiByAddress: 1 }, { trustProxy: 1 });
        expect((await from(server, '41.202.219.10')).status).toBe(200);
        expect((await from(server, '41.202.219.10')).status).toBe(429);
        expect((await from(server, '41.202.219.11')).status).toBe(200);
    });

    test('sans TRUST_PROXY, l’en-tête est ignoré et un avertissement est écrit une seule fois', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const server = mini({ apiByAddress: 1 });
            expect((await from(server, '41.202.219.10')).status).toBe(200);
            // Autre adresse annoncée, même connexion : même compteur.
            expect((await from(server, '41.202.219.11')).status).toBe(429);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toMatch(/TRUST_PROXY/);
        } finally {
            warn.mockRestore();
        }
    });

    test('TRUST_PROXY : nombre de proxys ou adresses, jamais « true »', () => {
        const read = (value) => {
            const before = process.env.TRUST_PROXY;
            process.env.TRUST_PROXY = value;
            try {
                let loaded;
                jest.isolateModules(() => { loaded = require('../config/env'); });
                return loaded.trustProxy;
            } finally {
                process.env.TRUST_PROXY = before;
            }
        };
        expect(read('')).toBe(false);
        expect(read('0')).toBe(false);
        expect(read('false')).toBe(false);
        expect(read('1')).toBe(1);
        expect(read(' 2 ')).toBe(2);
        expect(read('loopback')).toEqual(['loopback']);
        expect(read('10.0.0.1, 10.0.0.0/8')).toEqual(['10.0.0.1', '10.0.0.0/8']);
        expect(() => read('true')).toThrow(/TRUST_PROXY/);
    });
});

describe('branchement dans l’API', () => {
    let mongod;
    let address = 0;
    // Une adresse par test (lue grâce à trust proxy) : les compteurs de l'application ne se mélangent pas.
    const visitor = () => { address += 1; return `10.20.30.${address}`; };
    const post = (path, ip) => request(app).post(path).set('X-Forwarded-For', ip);

    beforeAll(async () => {
        mongod = await MongoMemoryServer.create();
        await mongoose.connect(mongod.getUri());
        await User.init();
    });

    afterAll(async () => {
        await mongoose.disconnect();
        await mongod.stop();
    });

    test('les limites sont coupées dans les tests tant qu’on ne les rallume pas', async () => {
        const res = await request(app).get('/api/health');
        expect(res.status).toBe(200);
        expect(res.headers['ratelimit-limit']).toBeUndefined();
    });

    describe('limites allumées', () => {
        beforeAll(() => {
            app.set('trust proxy', 1);
            rateLimits.setEnabled(true);
        });

        afterAll(() => {
            rateLimits.setEnabled(false);
            app.set('trust proxy', config.trustProxy);
        });

        test('garde-fou : par adresse sans connexion, par compte avec une session', async () => {
            const ip = visitor();
            const anonymous = await request(app).get('/api/health').set('X-Forwarded-For', ip);
            expect(anonymous.status).toBe(200);
            expect(limitOf(anonymous)).toBe(LIMITS.apiByAddress);
            const signedIn = await request(app).get('/api/health').set('X-Forwarded-For', ip).set('Cookie', `token=${tokenFor()}`);
            expect(limitOf(signedIn)).toBe(LIMITS.apiByAccount);
        });

        test('les routes qui envoient un code portent la limite « codes »', async () => {
            const ip = visitor();
            const phone = '699000101';
            const routes = ['/register', '/phone/request', '/web/password/request', '/request-password-reset'];
            for (const route of routes) {
                const res = await post(`/api/auth${route}`, ip).send({ phone });
                expect([route, res.status]).not.toEqual([route, 429]);
                expect([route, limitOf(res)]).toEqual([route, LIMITS.sendCode]);
            }
            const resend = await post('/api/auth/web/resend', ip).send({ challengeToken: 'jeton-inconnu' });
            expect(limitOf(resend)).toBe(LIMITS.sendCode);
            // Les routes partagent le compteur du numéro : il reste la limite moins les cinq demandes.
            const last = await post('/api/auth/phone/request', ip).send({ phone });
            expect(last.status).toBe(429);
            expect(Number(last.headers['ratelimit-remaining'])).toBe(0);
            // Sans numéro lisible, seul le plafond par adresse s'applique.
            expect(limitOf(await post('/api/auth/phone/request', ip).send({}))).toBe(LIMITS.sendCodeByAddress);
        });

        test('les routes où l’on propose un secret portent la limite « essais »', async () => {
            const ip = visitor();
            const routes = ['/login', '/verify-otp', '/phone/verify', '/web/login', '/web/verify', '/web/password/reset', '/verify-reset-otp', '/update-password'];
            for (const route of routes) {
                const body = ['/web/verify'].includes(route) ? { challengeToken: 'jeton-inconnu', code: '000000' } : { phone: '699000102' };
                const res = await post(`/api/auth${route}`, ip).send(body);
                expect([route, res.status >= 400 && res.status !== 429]).toEqual([route, true]);
                expect([route, limitOf(res)]).toEqual([route, LIMITS.checkSecret]);
            }
        });

        test('les autres routes de connexion ne portent que le garde-fou', async () => {
            const ip = visitor();
            for (const route of ['/logout', '/refresh', '/phone/register']) {
                const res = await post(`/api/auth${route}`, ip).send({});
                expect([route, limitOf(res)]).toEqual([route, LIMITS.apiByAddress]);
            }
        });

        test('trop d’essais ratés : la route se ferme pour ce numéro, pas pour les voisins de la même adresse', async () => {
            const ip = visitor();
            const attempt = (from, phone = '6 99 12 34 56') => post('/api/auth/phone/verify', from).send({ phone, code: '000000' });
            const statuses = await times(LIMITS.checkSecret, () => attempt(ip));
            expect(statuses).not.toContain(429);
            const refused = await attempt(ip);
            expect(refused.status).toBe(429);
            expect(refused.body).toMatchObject({ reason: 'rate' });
            expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
            // Changer d'adresse ne rouvre pas le numéro visé.
            expect((await attempt(visitor())).status).toBe(429);
            // Un autre abonné derrière la même adresse n'est pas touché.
            expect((await attempt(ip, '677 00 00 01')).status).not.toBe(429);
            // Le reste de l'API reste ouvert à l'adresse bloquée.
            expect((await request(app).get('/api/health').set('X-Forwarded-For', ip)).status).toBe(200);
        });

        // Une requête peut porter des champs que la route n'utilise pas. S'ils changeaient la clé du compteur,
        // il suffirait d'en glisser un différent à chaque essai pour ne jamais atteindre la limite.
        describe('un champ inutile à la route ne remet pas le compteur à zéro', () => {
            const decoys = (i) => ({
                phone: `6880${String(i).padStart(5, '0')}`,
                username: `leurre${i}`,
                email: `leurre${i}@example.com`,
                challengeToken: `leurre-${i}`,
            });
            const cases = [
                // Route, limite, champ que la route utilise pour trouver le compte.
                ['/register', 'sendCode', 'phone'],
                ['/phone/request', 'sendCode', 'phone'],
                ['/web/password/request', 'sendCode', 'phone'],
                ['/web/resend', 'sendCode', 'challengeToken'],
                ['/request-password-reset', 'sendCode', 'identifier'],
                ['/phone/verify', 'checkSecret', 'phone'],
                ['/web/login', 'checkSecret', 'phone'],
                ['/web/password/reset', 'checkSecret', 'phone'],
                ['/web/verify', 'checkSecret', 'challengeToken'],
                ['/login', 'checkSecret', 'identifier'],
                ['/verify-otp', 'checkSecret', 'identifier'],
                ['/verify-reset-otp', 'checkSecret', 'identifier'],
                ['/update-password', 'checkSecret', 'identifier'],
            ];

            test.each(cases)('%s (%s, vise %s)', async (route, kind, field) => {
                const ip = visitor();
                const index = cases.findIndex(([name]) => name === route);
                const target = field === 'phone' ? `6970001${String(index).padStart(2, '0')}` : `cible-${index}`;
                const send = (i) => post(`/api/auth${route}`, ip).send({
                    identifier: `leurre${i}`, ...decoys(i), [field]: target, password: 'mauvais-secret', code: '000000', otp: '000000',
                });
                const reasons = [];
                for (let i = 0; i <= LIMITS[kind]; i += 1) reasons.push((await send(i)).body.reason);
                expect(reasons.slice(0, -1)).not.toContain('rate');
                expect(reasons[LIMITS[kind]]).toBe('rate');
            });
        });

        test('connexion par identifiant : le vrai mot de passe reste bloqué après trop d’essais avec des leurres', async () => {
            const password = 'Bon-secret-2026';
            await User.create({ name: 'Aline Test', email: 'aline.debit@example.com', username: 'aline_debit', phone: '+237691000003', password });
            const ip = visitor();
            const login = (body) => post('/api/auth/login', ip).send(body);
            const identifier = 'aline.debit@example.com';
            expect((await login({ identifier, password })).status).toBe(200);
            const statuses = await times(LIMITS.checkSecret, (i) => login({ identifier, phone: `6880${String(i).padStart(5, '0')}`, password: 'faux' }));
            expect(statuses).toEqual(Array(LIMITS.checkSecret).fill(401));
            expect((await login({ identifier, phone: '688099999', password })).status).toBe(429);
            // Majuscules et espaces : même compte, même compteur.
            expect((await login({ identifier: ' Aline.Debit@Example.com ', password })).status).toBe(429);
        });

        test('connexion par nom d’utilisateur : le numéro ajouté à côté ne compte pas', async () => {
            const ip = visitor();
            const login = (i) => post('/api/auth/login', ip).send({ username: 'cible_username', phone: `6880${String(i).padStart(5, '0')}`, password: 'faux' });
            const statuses = await times(LIMITS.checkSecret + 1, login);
            expect(statuses).toEqual([...Array(LIMITS.checkSecret).fill(401), 429]);
        });

        test('un numéro écrit dans « identifier » compte avec le même numéro écrit dans « phone »', async () => {
            const ip = visitor();
            const login = (body) => post('/api/auth/login', ip).send({ ...body, password: 'faux' });
            await times(LIMITS.checkSecret, (i) => login(i % 2 ? { identifier: '+237691000004' } : { phone: '6 91 00 00 04' }));
            expect((await login({ identifier: '691000004' })).status).toBe(429);
            // Une adresse e-mail qui contient ces chiffres n'est pas ce numéro.
            expect((await login({ identifier: 'aline691000004@example.com' })).status).toBe(401);
        });

        test('les routes qui reçoivent des photos portent la limite « photos », comptée par compte', async () => {
            const ip = visitor();
            const collector = await User.create({ name: 'Ibrahim Test', firstName: 'Ibrahim', phone: '+237691000002', phoneVerifiedAt: new Date(), role: 'collector', collectorVerifiedAt: new Date() });
            const cookie = `token=${authService.generateToken(collector)}`;
            const routes = ['/api/reports', `/api/reports/${new mongoose.Types.ObjectId()}/proof`, '/api/dossiers/mine/documents/idFront'];
            for (const route of routes) {
                const res = await post(route, ip).set('Cookie', cookie);
                expect([route, res.status]).not.toEqual([route, 429]);
                expect([route, limitOf(res)]).toEqual([route, LIMITS.upload]);
            }
            const again = await post('/api/reports', visitor()).set('Cookie', cookie);
            // Autre adresse, même compte : le compteur suit le compte.
            expect(Number(again.headers['ratelimit-remaining'])).toBe(LIMITS.upload - routes.length - 1);
        });
    });
});
