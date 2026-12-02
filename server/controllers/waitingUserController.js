const crypto = require('crypto');
const Joi = require('joi');
const WaitingUser = require('../models/WaitingUser');
const config = require('../config/env');
const messageService = require('../services/messageService');

const schema = Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    phone: Joi.string().trim().required(),
    quartier: Joi.string().trim().min(2).max(60).required(),
    profile: Joi.string().valid('menage', 'entreprise', 'collecteur').default('menage'),
    email: Joi.string().trim().lowercase().email({ tlds: false }).allow('', null),
    referralCode: Joi.string().trim().uppercase().max(24).allow('', null),
    consent: Joi.boolean().valid(true).required(),
    // Langue du site au moment de l'inscription, pour le message de confirmation.
    lang: Joi.string().valid('fr', 'en', 'es').default('fr'),
    // Facultatif : envoyé seulement si la personne a choisi de partager sa position.
    location: Joi.object({
        lat: Joi.number().min(-90).max(90).required(),
        lng: Joi.number().min(-180).max(180).required(),
        accuracy: Joi.number().min(0).max(100000).default(0),
    }).allow(null),
});

const fieldMessages = {
    name: 'Indiquez votre nom complet.',
    phone: 'Indiquez un numéro camerounais à 9 chiffres, par exemple 6 99 12 34 56.',
    quartier: 'Indiquez votre quartier.',
    profile: 'Choisissez un profil.',
    email: 'Cette adresse e-mail n’est pas valide.',
    referralCode: 'Ce code de parrainage n’est pas valide.',
    consent: 'Votre accord est nécessaire pour vous écrire sur WhatsApp.',
    location: 'La position transmise n’est pas valide.',
};

// « 6 99 12 34 56 », « 699123456 », « +237 699 12 34 56 » → « +237699123456 ».
const normalizePhone = (raw) => {
    let digits = String(raw).replace(/\D/g, '');
    if (digits.startsWith('00237')) digits = digits.slice(5);
    else if (digits.startsWith('237') && digits.length === 12) digits = digits.slice(3);
    return /^6\d{8}$/.test(digits) ? `+237${digits}` : null;
};

const quartierKeyOf = (quartier) =>
    quartier.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Trois décimales ≈ 100 m : assez pour situer un quartier, pas une adresse.
const roundLocation = (location) => (location
    ? { lat: Math.round(location.lat * 1000) / 1000, lng: Math.round(location.lng * 1000) / 1000, accuracy: Math.round(location.accuracy) }
    : undefined);

const firstNameOf = (name) => name.trim().split(/\s+/)[0];

// Code lisible : prénom en majuscules + 3 caractères sans ambiguïté (ni 0/O, ni 1/I).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newReferralCode = (name) => {
    const base = firstNameOf(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10) || 'AMI';
    const bytes = crypto.randomBytes(3);
    const suffix = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
    return `${base}-${suffix}`;
};

exports.register = async (req, res) => {
    const { value, error } = schema.validate(req.body || {}, { abortEarly: false, stripUnknown: true });
    const errors = {};
    if (error) {
        for (const d of error.details) errors[d.path[0]] = fieldMessages[d.path[0]] || 'Valeur invalide.';
    }
    const phone = value && value.phone ? normalizePhone(value.phone) : null;
    if (!errors.phone && !phone) errors.phone = fieldMessages.phone;
    if (Object.keys(errors).length) {
        return res.status(400).json({ message: 'Certains champs sont à corriger.', errors });
    }

    try {
        if (await WaitingUser.exists({ phone })) {
            return res.status(409).json({ message: 'Ce numéro est déjà inscrit sur la waitlist.', errors: { phone: 'Ce numéro est déjà inscrit sur la waitlist.' } });
        }
        const email = value.email || undefined;
        if (email && await WaitingUser.exists({ email })) {
            return res.status(409).json({ message: 'Cette adresse e-mail est déjà inscrite.', errors: { email: 'Cette adresse e-mail est déjà inscrite.' } });
        }

        // Un code de parrainage inconnu n'empêche pas l'inscription : il est simplement ignoré.
        const sponsor = value.referralCode ? await WaitingUser.findOne({ referralCode: value.referralCode }) : null;
        const quartierKey = quartierKeyOf(value.quartier);

        let user;
        for (let attempt = 0; attempt < 5 && !user; attempt += 1) {
            try {
                user = await WaitingUser.create({
                    name: value.name,
                    phone,
                    email,
                    profile: value.profile,
                    quartier: value.quartier,
                    quartierKey,
                    consentWhatsapp: true,
                    location: roundLocation(value.location),
                    referralCode: newReferralCode(value.name),
                    referredBy: sponsor ? sponsor.referralCode : undefined,
                });
            } catch (err) {
                // Collision sur le code de parrainage : on en tire un autre.
                const dupCode = err && err.code === 11000 && err.keyPattern && err.keyPattern.referralCode;
                if (!dupCode) throw err;
            }
        }
        if (!user) throw new Error('Impossible de générer un code de parrainage unique');

        if (sponsor) await WaitingUser.updateOne({ _id: sponsor._id }, { $inc: { referralsCount: 1 } });

        const position = await WaitingUser.countDocuments({ quartierKey, registeredAt: { $lte: user.registeredAt } });

        // Confirmation par WhatsApp. Un échec d'envoi ne doit pas faire échouer l'inscription.
        try {
            await messageService.send({
                kind: 'waitlist',
                phone: user.phone,
                template: 'waitlistConfirmation',
                lang: value.lang,
                params: { firstName: firstNameOf(user.name), position, quartier: user.quartier, url: `${config.siteUrl}/i/${user.referralCode.toLowerCase()}` },
                ttlMs: 7 * 24 * 60 * 60 * 1000,
            });
        } catch (err) {
            console.error('Confirmation waitlist non mise en file:', err.message);
        }
        return res.status(201).json({
            firstName: firstNameOf(user.name),
            quartier: user.quartier,
            position,
            referralCode: user.referralCode,
            sponsored: Boolean(sponsor),
        });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(409).json({ message: 'Ce numéro est déjà inscrit sur la waitlist.', errors: { phone: 'Ce numéro est déjà inscrit sur la waitlist.' } });
        }
        console.error('Erreur inscription waitlist:', err);
        return res.status(500).json({ message: 'Erreur serveur' });
    }
};

exports.count = async (req, res) => {
    try {
        const count = await WaitingUser.estimatedDocumentCount();
        res.set('Cache-Control', 'public, max-age=60');
        return res.json({ count });
    } catch (err) {
        console.error('Erreur compteur waitlist:', err);
        return res.status(500).json({ message: 'Erreur serveur' });
    }
};

// Page d'invitation : seul le prénom du parrain est exposé.
exports.invite = async (req, res) => {
    try {
        const code = String(req.params.code || '').trim().toUpperCase();
        const sponsor = /^[A-Z]{1,10}-[A-Z0-9]{3}$/.test(code) ? await WaitingUser.findOne({ referralCode: code }) : null;
        if (!sponsor) return res.status(404).json({ message: 'Invitation introuvable' });
        return res.json({ firstName: firstNameOf(sponsor.name), referralCode: sponsor.referralCode });
    } catch (err) {
        console.error('Erreur invitation waitlist:', err);
        return res.status(500).json({ message: 'Erreur serveur' });
    }
};

exports._internals = { normalizePhone, quartierKeyOf };
