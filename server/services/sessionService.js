const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const RefreshToken = require('../models/RefreshToken');

const ACCESS_TTL_S = 15 * 60; // 15 minutes
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours

const COOKIE = { httpOnly: true, secure: config.isProduction, sameSite: 'strict' };
// Le jeton de rafraîchissement n'est envoyé qu'aux routes d'authentification.
const REFRESH_COOKIE = { ...COOKIE, path: '/api/auth' };

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const accessToken = (user) => jwt.sign({ id: user._id, role: user.role }, config.jwtSecret, { expiresIn: ACCESS_TTL_S });

const setCookies = (res, access, refresh) => {
    res.cookie('token', access, { ...COOKIE, maxAge: ACCESS_TTL_S * 1000 });
    res.cookie('refresh', refresh, { ...REFRESH_COOKIE, maxAge: REFRESH_TTL_MS });
};

const create = async (user, req, family = crypto.randomUUID()) => {
    const refresh = crypto.randomBytes(48).toString('base64url');
    await RefreshToken.create({
        user: user._id,
        tokenHash: hash(refresh),
        family,
        userAgent: (req.get('User-Agent') || '').slice(0, 300),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });
    return refresh;
};

const readRefresh = (req) => (req.cookies && req.cookies.refresh) || (req.body && req.body.refreshToken) || null;

module.exports = {
    ACCESS_TTL_S,

    // Ouvre une session : jeton d'accès court et jeton de rafraîchissement, en cookies httpOnly.
    async open(res, user, req) {
        const access = accessToken(user);
        setCookies(res, access, await create(user, req));
        return { accessToken: access, expiresIn: ACCESS_TTL_S };
    },

    // Renouvelle la session. Renvoie null si le jeton est absent, inconnu, expiré ou révoqué.
    async rotate(req, res, findUser) {
        const given = readRefresh(req);
        if (!given) return null;
        const current = await RefreshToken.findOne({ tokenHash: hash(given) });
        if (!current || current.expiresAt < new Date()) return null;
        if (current.revokedAt) {
            // Un jeton déjà remplacé est rejoué : il a pu être volé. Toute la connexion est fermée.
            await RefreshToken.updateMany({ family: current.family, revokedAt: null }, { revokedAt: new Date() });
            return null;
        }
        const user = await findUser(current.user);
        if (!user || user.isActive === false) return null;
        current.revokedAt = new Date();
        await current.save();
        const access = accessToken(user);
        setCookies(res, access, await create(user, req, current.family));
        return { user, accessToken: access, expiresIn: ACCESS_TTL_S };
    },

    // Ferme la session courante et efface les cookies.
    async close(req, res) {
        const given = readRefresh(req);
        if (given) {
            const current = await RefreshToken.findOne({ tokenHash: hash(given) });
            if (current) await RefreshToken.updateMany({ family: current.family, revokedAt: null }, { revokedAt: new Date() });
        }
        res.clearCookie('token', COOKIE);
        res.clearCookie('refresh', REFRESH_COOKIE);
    },
};
