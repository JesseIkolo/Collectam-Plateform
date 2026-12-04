const crypto = require('crypto');
const config = require('../config/env');
const OtpChallenge = require('../models/OtpChallenge');
const messageService = require('./messageService');

const CODE_TTL_MS = 10 * 60 * 1000; // le code vaut 10 minutes
const RESEND_COOLDOWN_MS = 45 * 1000; // « Renvoyer le code dans 0:45 »
const MAX_ATTEMPTS = 3; // « Code incorrect · 2 essais restants » après la première erreur
const MAX_SENDS_PER_HOUR = 3; // « 3 envois par heure maximum » (note de l'écran A3)
const HOUR_MS = 60 * 60 * 1000;

const hashCode = (phone, code) => crypto.createHmac('sha256', config.jwtSecret).update(`${phone}:${code}`).digest('hex');

module.exports = {
    CODE_TTL_MS,
    RESEND_COOLDOWN_MS,
    MAX_ATTEMPTS,

    // Envoie un nouveau code. Renvoie { ok } ou { ok: false, reason, retryAfter } (secondes).
    async request(phone, lang) {
        const now = Date.now();
        const existing = await OtpChallenge.findOne({ phone });
        let sendCount = 1;
        let windowStart = new Date(now);
        if (existing) {
            const sinceLast = now - existing.lastSentAt.getTime();
            if (sinceLast < RESEND_COOLDOWN_MS) {
                return { ok: false, reason: 'cooldown', retryAfter: Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000) };
            }
            if (now - existing.windowStart.getTime() < HOUR_MS) {
                if (existing.sendCount >= MAX_SENDS_PER_HOUR) {
                    return { ok: false, reason: 'limit', retryAfter: Math.ceil((existing.windowStart.getTime() + HOUR_MS - now) / 1000) };
                }
                sendCount = existing.sendCount + 1;
                windowStart = existing.windowStart;
            }
        }
        const code = crypto.randomInt(100000, 1000000).toString();
        await OtpChallenge.findOneAndUpdate(
            { phone },
            { phone, codeHash: hashCode(phone, code), attemptsLeft: MAX_ATTEMPTS, lastSentAt: new Date(now), sendCount, windowStart, expiresAt: new Date(now + CODE_TTL_MS) },
            { upsert: true, setDefaultsOnInsert: true },
        );
        await messageService.send({ kind: 'otp', phone, template: 'otp', lang, params: { code }, ttlMs: CODE_TTL_MS });
        return { ok: true };
    },

    // Vérifie le code. Renvoie { ok } ou { ok: false, reason: 'invalid' | 'expired' | 'locked', attemptsLeft }.
    async verify(phone, code) {
        const challenge = await OtpChallenge.findOne({ phone });
        if (!challenge || challenge.expiresAt < new Date()) return { ok: false, reason: 'expired' };
        if (challenge.attemptsLeft <= 0) return { ok: false, reason: 'locked', attemptsLeft: 0 };
        const given = Buffer.from(hashCode(phone, String(code)));
        const expected = Buffer.from(challenge.codeHash);
        if (!crypto.timingSafeEqual(given, expected)) {
            challenge.attemptsLeft -= 1;
            await challenge.save();
            return { ok: false, reason: challenge.attemptsLeft > 0 ? 'invalid' : 'locked', attemptsLeft: challenge.attemptsLeft };
        }
        // Code consommé : il ne peut pas resservir. Le compteur d'envois de la fenêtre est conservé.
        challenge.expiresAt = new Date(0);
        await challenge.save();
        return { ok: true };
    },
};
