const crypto = require('crypto');
const config = require('../config/env');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 min

// Seul endroit où les OTP sont générés et vérifiés (inscription et reset du mot de passe).
module.exports = {
    async generateOTP(user) {
        const code = crypto.randomInt(100000, 1000000).toString();
        user.otp = { code, expiresAt: new Date(Date.now() + OTP_TTL_MS) };
        await user.save();
        // TODO (sprint 2) : envoyer l'OTP par SMS/WhatsApp via notificationService.
        if (!config.isProduction && !config.isTest) {
            console.log(`[OTP] Envoyé à ${user.phone}: ${code}`);
        }
        return code;
    },

    // Vérifie sans consommer (étape intermédiaire du reset).
    isValid(user, code) {
        if (!user || !user.otp || !user.otp.code) return false;
        if (user.otp.code !== code) return false;
        if (user.otp.expiresAt && user.otp.expiresAt < new Date()) return false;
        return true;
    },

    // Vérifie puis consomme l'OTP.
    async validateOTP(user, code) {
        if (!this.isValid(user, code)) return false;
        user.otp = undefined;
        await user.save();
        return true;
    },
};
