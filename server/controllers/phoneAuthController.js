const Joi = require('joi');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const WaitingUser = require('../models/WaitingUser');
const phoneOtpService = require('../services/phoneOtpService');
const sessionService = require('../services/sessionService');
const { normalizeCameroonPhone } = require('../utils/phone');

// Connexion et inscription par téléphone, sans mot de passe (flow 1, écrans A3 à A6 et B1, B2).
// 1. /phone/request : envoie un code au numéro, qu'un compte existe ou non.
// 2. /phone/verify  : compte existant → session ouverte ; sinon → jeton d'inscription.
// 3. /phone/register : crée le compte avec le jeton d'inscription, puis ouvre la session.

const REGISTRATION_TTL_S = 30 * 60;
const PHONE_MESSAGE = 'Indiquez un numéro camerounais à 9 chiffres, par exemple 6 99 12 34 56.';

const publicUser = (user) => ({
    id: user._id,
    name: user.name,
    firstName: user.firstName,
    phone: user.phone,
    role: user.role,
    type: user.type,
    profile: user.profile,
    // Seuls les collecteurs dont le dossier est validé reçoivent des missions.
    collectorVerified: user.role === 'collector' ? Boolean(user.collectorVerifiedAt) : undefined,
    quartier: user.quartier,
    lang: user.lang,
});

const serverError = (res, scope, err) => {
    console.error(`[PhoneAuth][${scope}]`, err);
    res.status(500).json({ message: 'Erreur serveur' });
};

const requestSchema = Joi.object({ phone: Joi.string().required(), lang: Joi.string().valid('fr', 'en', 'es').default('fr') });
const verifySchema = Joi.object({ phone: Joi.string().required(), code: Joi.string().pattern(/^\d{6}$/).required() });
const registerSchema = Joi.object({
    registrationToken: Joi.string().required(),
    name: Joi.string().trim().min(2).max(100).required(),
    profile: Joi.string().valid('menage', 'entreprise', 'collecteur').required(),
    quartier: Joi.string().trim().min(2).max(60).required(),
    // Obligatoire : beaucoup de rues n'ont pas de nom (note de l'écran A5).
    landmark: Joi.string().trim().min(3).max(160).required(),
    lang: Joi.string().valid('fr', 'en', 'es').default('fr'),
    location: Joi.object({
        lat: Joi.number().min(-90).max(90).required(),
        lng: Joi.number().min(-180).max(180).required(),
        accuracy: Joi.number().min(0).max(100000).default(0),
    }).allow(null),
});

exports.requestCode = async (req, res) => {
    try {
        const { value, error } = requestSchema.validate(req.body || {}, { stripUnknown: true });
        const phone = error ? null : normalizeCameroonPhone(value.phone);
        if (!phone) return res.status(400).json({ message: PHONE_MESSAGE, errors: { phone: PHONE_MESSAGE } });

        const result = await phoneOtpService.request(phone, value.lang);
        if (!result.ok) {
            res.set('Retry-After', String(result.retryAfter));
            return res.status(429).json({
                message: result.reason === 'cooldown' ? 'Un code vient d’être envoyé. Patientez avant d’en demander un autre.' : 'Trop de codes demandés pour ce numéro. Réessayez plus tard.',
                reason: result.reason,
                retryAfter: result.retryAfter,
            });
        }
        return res.json({
            channel: 'whatsapp',
            expiresIn: phoneOtpService.CODE_TTL_MS / 1000,
            resendIn: phoneOtpService.RESEND_COOLDOWN_MS / 1000,
        });
    } catch (err) {
        return serverError(res, 'Request', err);
    }
};

exports.verifyCode = async (req, res) => {
    try {
        const { value, error } = verifySchema.validate(req.body || {}, { stripUnknown: true });
        const phone = error ? null : normalizeCameroonPhone(value.phone);
        if (!phone) return res.status(400).json({ message: 'Numéro ou code invalide.', reason: 'invalid' });

        const result = await phoneOtpService.verify(phone, value.code);
        if (!result.ok) {
            const messages = {
                invalid: `Code incorrect · ${result.attemptsLeft} essai${result.attemptsLeft > 1 ? 's' : ''} restant${result.attemptsLeft > 1 ? 's' : ''}`,
                locked: 'Trop d’essais. Demandez un nouveau code.',
                expired: 'Ce code a expiré. Demandez-en un nouveau.',
            };
            return res.status(400).json({ message: messages[result.reason], reason: result.reason, attemptsLeft: result.attemptsLeft });
        }

        const user = await User.findOne({ phone });
        if (user) {
            if (user.isActive === false) return res.status(403).json({ message: 'Ce compte est suspendu. Contactez le support.', reason: 'suspended' });
            if (!user.phoneVerifiedAt) { user.phoneVerifiedAt = new Date(); await user.save(); }
            const session = await sessionService.open(res, user, req);
            return res.json({ registered: true, user: publicUser(user), ...session });
        }
        // Numéro vérifié mais pas encore de compte : l'application affiche l'écran « Faisons connaissance ».
        const registrationToken = jwt.sign({ phone, purpose: 'register' }, config.jwtSecret, { expiresIn: REGISTRATION_TTL_S });
        return res.json({ registered: false, registrationToken, expiresIn: REGISTRATION_TTL_S });
    } catch (err) {
        return serverError(res, 'Verify', err);
    }
};

exports.completeRegistration = async (req, res) => {
    try {
        const { value, error } = registerSchema.validate(req.body || {}, { abortEarly: false, stripUnknown: true });
        if (error) {
            const errors = {};
            for (const d of error.details) errors[d.path[0]] = 'Valeur manquante ou invalide.';
            return res.status(400).json({ message: 'Certains champs sont à corriger.', errors });
        }
        let payload;
        try {
            payload = jwt.verify(value.registrationToken, config.jwtSecret);
        } catch {
            payload = null;
        }
        if (!payload || payload.purpose !== 'register' || !payload.phone) {
            return res.status(401).json({ message: 'Votre vérification a expiré. Redemandez un code.', reason: 'expired' });
        }

        const name = value.name;
        const user = await User.create({
            name,
            firstName: name.split(/\s+/)[0],
            phone: payload.phone,
            phoneVerifiedAt: new Date(),
            profile: value.profile,
            type: value.profile === 'entreprise' ? 'entreprise' : 'domestique',
            role: value.profile === 'collecteur' ? 'collector' : 'user',
            quartier: value.quartier,
            landmark: value.landmark,
            lang: value.lang,
            location: value.location
                ? { lat: Math.round(value.location.lat * 1000) / 1000, lng: Math.round(value.location.lng * 1000) / 1000, accuracy: Math.round(value.location.accuracy) }
                : undefined,
        });
        // Inscrit de la waitlist : l'écran de bienvenue lui annonce son bonus.
        const fromWaitlist = Boolean(await WaitingUser.exists({ phone: payload.phone }));
        const session = await sessionService.open(res, user, req);
        return res.status(201).json({ user: publicUser(user), fromWaitlist, ...session });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(409).json({ message: 'Un compte existe déjà pour ce numéro. Connectez-vous.', reason: 'exists' });
        }
        return serverError(res, 'Register', err);
    }
};

exports.refresh = async (req, res) => {
    try {
        const session = await sessionService.rotate(req, res, (id) => User.findById(id));
        if (!session) {
            await sessionService.close(req, res);
            return res.status(401).json({ message: 'Session expirée. Reconnectez-vous.' });
        }
        return res.json({ user: publicUser(session.user), accessToken: session.accessToken, expiresIn: session.expiresIn });
    } catch (err) {
        return serverError(res, 'Refresh', err);
    }
};
