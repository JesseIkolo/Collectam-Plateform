const mongoose = require('mongoose');

// File des messages WhatsApp à envoyer. L'extension « pont WhatsApp » du staff la relève
// et envoie chaque message depuis WhatsApp Web (voir tools/whatsapp-bridge).
const messageOutboxSchema = new mongoose.Schema({
    phone: { type: String, required: true, match: /^\+\d{8,15}$/ },
    message: { type: String, required: true, maxlength: 1000 },
    kind: { type: String, enum: ['otp', 'waitlist', 'dossier'], required: true },
    status: { type: String, enum: ['pending', 'sent'], default: 'pending', index: true },
    sentAt: Date,
    // MongoDB supprime l'entrée à cette date (index TTL) : un code périmé ne reste pas en base.
    expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

messageOutboxSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('MessageOutbox', messageOutboxSchema);
