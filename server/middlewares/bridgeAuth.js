const crypto = require('crypto');
const config = require('../config/env');

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

// Protège la file du pont WhatsApp : en-tête X-Bridge-Token, comparé en temps constant.
module.exports = (req, res, next) => {
    if (!config.bridgeToken) {
        return res.status(503).json({ success: false, error: { message: 'Pont WhatsApp non configuré' } });
    }
    const given = req.get('X-Bridge-Token') || '';
    if (!crypto.timingSafeEqual(digest(given), digest(config.bridgeToken))) {
        return res.status(401).json({ success: false, error: { message: 'Jeton du pont invalide' } });
    }
    return next();
};
