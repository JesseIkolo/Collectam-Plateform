const mongoose = require('mongoose');
const MessageOutbox = require('../models/MessageOutbox');

// Réponses au format { success, data } attendu par l'extension du pont WhatsApp.
exports.list = async (req, res) => {
    try {
        const entries = await MessageOutbox.find({ status: 'pending', expiresAt: { $gt: new Date() } })
            .sort({ createdAt: 1 })
            .limit(20);
        const items = entries.map((e) => ({ id: e.id, phone: e.phone, message: e.message, kind: e.kind, createdAt: e.createdAt }));
        return res.json({ success: true, data: { items } });
    } catch (err) {
        console.error('Erreur lecture file du pont:', err);
        return res.status(500).json({ success: false, error: { message: 'Erreur serveur' } });
    }
};

exports.markSent = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).json({ success: false, error: { message: 'Message introuvable' } });
        }
        const entry = await MessageOutbox.findOneAndUpdate(
            { _id: req.params.id, status: 'pending' },
            { status: 'sent', sentAt: new Date() },
            { new: true },
        );
        if (!entry) return res.status(404).json({ success: false, error: { message: 'Message introuvable ou déjà envoyé' } });
        return res.json({ success: true, data: { id: entry.id, status: entry.status } });
    } catch (err) {
        console.error('Erreur marquage envoyé:', err);
        return res.status(500).json({ success: false, error: { message: 'Erreur serveur' } });
    }
};
