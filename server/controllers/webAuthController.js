const crypto = require('crypto');
const Joi = require('joi');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const TrustedDevice = require('../models/TrustedDevice');
const phoneOtpService = require('../services/phoneOtpService');
const sessionService = require('../services/sessionService');
const passwordPolicy = require('../services/passwordPolicy');
const { normalizeCameroonPhone } = require('../utils/phone');

// Connexion web des espaces professionnels (flow 1, écrans C1, C2, C4 et C5).
// 1. /web/login  : numéro et mot de passe. Appareil de confiance → session ; sinon code par WhatsApp.
// 2. /web/verify : code de la seconde étape → session.
// 3. /web/password/request puis /web/password/reset : mot de passe oublié.

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const CHALLENGE_TTL_S = 10 * 60;
const TRUST_MS = 30 * 24 * 60 * 60 * 1000;
const TRUST_COOKIE = { httpOnly: true, secure: config.isProduction, sameSite: 'strict', path: '/api/auth' };

const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
// « +237699123456 » → « +237 6 •• •• •• 56 »
const maskPhone = (phone) => `+237 ${phone.slice(4, 5)} •• •• •• ${phone.slice(-2)}`;

const publicUser = (user) => ({
    id: user._id,
    name: user.name,
    firstName: user.firstName,
    phone: user.phone,
    email: user.email,
    role: user.role,
    type: user.type,
    profile: user.profile,
    lang: user.lang,
});

const serverError = (res, scope, err) => {
    console.error(`[WebAuth][${scope}]`, err);
    res.status(500).json({ message: 'Erreur serveur' });
};

const lang = Joi.string().valid('fr', 'en', 'es').default('fr');
const loginSchema = Joi.object({ phone: Joi.string().required(), password: Joi.string().required(), remember: Joi.boolean().default(false), lang });
const verifySchema = Joi.object({ challengeToken: Joi.string().required(), code: Joi.string().pattern(/^\d{6}$/).required(), trustDevice: Joi.boolean().default(false) });
const resendSchema = Joi.object({ challengeToken: Joi.string().required(), lang });
const resetRequestSchema = Joi.object({ phone: Joi.string().required(), lang });
const resetSchema = Joi.object({ phone: Joi.string().required(), code: Joi.string().pattern(/^\d{6}$/).required(), password: Joi.string().required() });

const readChallenge = (token) => {
    try {
        const payload = jwt.verify(token, config.jwtSecret);
        return payload.purpose === '2fa' ? payload : null;
    } catch {
        return null;
    }
};

const isTrusted = async (req, user) => {
    const token = req.cookies && req.cookies.trusted;
    if (!token) return false;
    return Boolean(await TrustedDevice.exists({ user: user._id, tokenHash: hash(token), expiresAt: { $gt: new Date() } }));
};

const cooldownResponse = (res, result) => {
    res.set('Retry-After', String(result.retryAfter));
    return res.status(429).json({
        message: result.reason === 'cooldown' ? 'Un code vient d’être envoyé. Patientez avant d’en demander un autre.' : 'Trop de codes demandés pour ce numéro. Réessayez plus tard.',
        reason: result.reason,
        retryAfter: result.retryAfter,
    });
};

exports.login = async (req, res) => {
    try {
        const { value, error } = loginSchema.validate(req.body || {}, { stripUnknown: true });
        const phone = error ? null : normalizeCameroonPhone(value.phone);
        const invalid = () => res.status(401).json({ message: 'Numéro ou mot de passe incorrect.', reason: 'credentials' });
        if (!phone) return invalid();

        const user = await User.findOne({ phone }).select('+password');
        // Un compte sans mot de passe (ménage, collecteur) se connecte par code dans l'application mobile.
        if (!user || !user.password) return invalid();
        if (user.lockedUntil && user.lockedUntil > new Date()) {
            const retryAfter = Math.ceil((user.lockedUntil - Date.now()) / 1000);
            res.set('Retry-After', String(retryAfter));
            return res.status(429).json({ message: 'Trop d’essais. Réessayez dans quelques minutes.', reason: 'locked', retryAfter });
        }
        if (!(await user.comparePassword(value.password))) {
            user.loginFailures = (user.loginFailures || 0) + 1;
            if (user.loginFailures >= MAX_FAILURES) {
                user.lockedUntil = new Date(Date.now() + LOCK_MS);
                user.loginFailures = 0;
            }
            await user.save();
            return invalid();
        }
        if (user.isActive === false) return res.status(403).json({ message: 'Ce compte est suspendu. Contactez le support.', reason: 'suspended' });
        if (user.loginFailures || user.lockedUntil) {
            user.loginFailures = 0;
            user.lockedUntil = undefined;
            await user.save();
        }

        if (await isTrusted(req, user)) {
            const session = await sessionService.open(res, user, req, { persistent: value.remember });
            return res.json({ twoFactor: false, user: publicUser(user), expiresIn: session.expiresIn });
        }

        // Seconde étape : un code par WhatsApp. Si un code vient de partir, on réutilise celui-là.
        const sent = await phoneOtpService.request(phone, value.lang);
        if (!sent.ok && sent.reason === 'limit') return cooldownResponse(res, sent);
        const challengeToken = jwt.sign({ id: String(user._id), purpose: '2fa', remember: value.remember }, config.jwtSecret, { expiresIn: CHALLENGE_TTL_S });
        return res.json({
            twoFactor: true,
            challengeToken,
            maskedPhone: maskPhone(phone),
            resendIn: sent.ok ? phoneOtpService.RESEND_COOLDOWN_MS / 1000 : sent.retryAfter,
        });
    } catch (err) {
        return serverError(res, 'Login', err);
    }
};

exports.resend = async (req, res) => {
    try {
        const { value, error } = resendSchema.validate(req.body || {}, { stripUnknown: true });
        const challenge = error ? null : readChallenge(value.challengeToken);
        const user = challenge ? await User.findById(challenge.id) : null;
        if (!user) return res.status(401).json({ message: 'Votre connexion a expiré. Recommencez.', reason: 'expired' });
        const sent = await phoneOtpService.request(user.phone, value.lang);
        if (!sent.ok) return cooldownResponse(res, sent);
        return res.json({ resendIn: phoneOtpService.RESEND_COOLDOWN_MS / 1000 });
    } catch (err) {
        return serverError(res, 'Resend', err);
    }
};

const codeError = (res, result) => {
    const messages = {
        invalid: `Code incorrect · ${result.attemptsLeft} essai${result.attemptsLeft > 1 ? 's' : ''} restant${result.attemptsLeft > 1 ? 's' : ''}`,
        locked: 'Trop d’essais. Demandez un nouveau code.',
        expired: 'Ce code a expiré. Demandez-en un nouveau.',
    };
    return res.status(400).json({ message: messages[result.reason], reason: result.reason, attemptsLeft: result.attemptsLeft });
};

exports.verify = async (req, res) => {
    try {
        const { value, error } = verifySchema.validate(req.body || {}, { stripUnknown: true });
        if (error) return res.status(400).json({ message: 'Code invalide.', reason: 'invalid' });
        const challenge = readChallenge(value.challengeToken);
        const user = challenge ? await User.findById(challenge.id) : null;
        if (!user || user.isActive === false) return res.status(401).json({ message: 'Votre connexion a expiré. Recommencez.', reason: 'expired' });

        const result = await phoneOtpService.verify(user.phone, value.code);
        if (!result.ok) return codeError(res, result);

        if (value.trustDevice) {
            const token = crypto.randomBytes(32).toString('base64url');
            await TrustedDevice.create({ user: user._id, tokenHash: hash(token), userAgent: (req.get('User-Agent') || '').slice(0, 300), expiresAt: new Date(Date.now() + TRUST_MS) });
            res.cookie('trusted', token, { ...TRUST_COOKIE, maxAge: TRUST_MS });
        }
        const session = await sessionService.open(res, user, req, { persistent: Boolean(challenge.remember) });
        return res.json({ user: publicUser(user), expiresIn: session.expiresIn });
    } catch (err) {
        return serverError(res, 'Verify', err);
    }
};

exports.requestPasswordReset = async (req, res) => {
    try {
        const { value, error } = resetRequestSchema.validate(req.body || {}, { stripUnknown: true });
        const phone = error ? null : normalizeCameroonPhone(value.phone);
        if (!phone) return res.status(400).json({ message: 'Numéro invalide.', reason: 'phone' });
        // Même réponse qu'un compte professionnel existe ou non pour ce numéro.
        const user = await User.findOne({ phone }).select('+password');
        if (user && user.password && user.isActive !== false) await phoneOtpService.request(phone, value.lang);
        return res.json({ maskedPhone: maskPhone(phone), resendIn: phoneOtpService.RESEND_COOLDOWN_MS / 1000 });
    } catch (err) {
        return serverError(res, 'ResetRequest', err);
    }
};

exports.resetPassword = async (req, res) => {
    try {
        const { value, error } = resetSchema.validate(req.body || {}, { stripUnknown: true });
        const phone = error ? null : normalizeCameroonPhone(value.phone);
        if (!phone) return res.status(400).json({ message: 'Code invalide.', reason: 'invalid' });

        // Les règles du mot de passe sont vérifiées avant de consommer le code.
        const failed = passwordPolicy.check(value.password);
        if (failed.length) return res.status(400).json({ message: 'Ce mot de passe ne respecte pas les règles.', reason: 'password', rules: failed });

        const user = await User.findOne({ phone }).select('+password +passwordHistory');
        if (user && user.password && await passwordPolicy.isReused(user, value.password)) {
            return res.status(400).json({ message: 'Choisissez un mot de passe différent des trois derniers.', reason: 'password', rules: ['reused'] });
        }

        const result = await phoneOtpService.verify(phone, value.code);
        if (!result.ok) return codeError(res, result);
        if (!user || !user.password || user.isActive === false) return res.status(400).json({ message: 'Ce code a expiré. Demandez-en un nouveau.', reason: 'expired' });

        passwordPolicy.remember(user);
        user.password = value.password;
        user.loginFailures = 0;
        user.lockedUntil = undefined;
        await user.save();
        // Toutes les sessions et tous les appareils de confiance sont fermés : seul celui-ci reste connecté.
        await sessionService.closeAll(user._id);
        await TrustedDevice.deleteMany({ user: user._id });
        res.clearCookie('trusted', TRUST_COOKIE);
        const session = await sessionService.open(res, user, req, { persistent: false });
        return res.json({ user: publicUser(user), expiresIn: session.expiresIn });
    } catch (err) {
        return serverError(res, 'Reset', err);
    }
};
