const config = require('../config/env');
const MessageOutbox = require('../models/MessageOutbox');
const { render } = require('./messageTemplates');

// Seul point d'envoi des messages aux usagers (OTP, confirmations).
// Transport actuel : le pont WhatsApp. Avec BRIDGE_TOKEN, le message est déposé dans la file
// que relève l'extension du staff. Sans jeton, rien n'est envoyé : en développement, le message
// est écrit dans la console pour pouvoir tester.
// Pour passer plus tard à un fournisseur (API WhatsApp Business, SMS), c'est ici qu'on branche.
module.exports = {
    async send({ kind, phone, template, lang = 'fr', params = {}, ttlMs }) {
        const message = render(template, lang, params);
        if (!config.bridgeToken) {
            if (!config.isProduction && !config.isTest) console.log(`[MESSAGE ${kind}] à ${phone}: ${message}`);
            return { queued: false };
        }
        const entry = await MessageOutbox.create({ kind, phone, message, expiresAt: new Date(Date.now() + ttlMs) });
        return { queued: true, id: entry.id };
    },
};
