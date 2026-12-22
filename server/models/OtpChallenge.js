const mongoose = require('mongoose');

// Code de vérification en cours pour un numéro (inscription et connexion par téléphone).
// Un seul par numéro ; le code n'est jamais stocké en clair ici.
const otpChallengeSchema = new mongoose.Schema({
    phone: { type: String, required: true, unique: true },
    codeHash: { type: String, required: true },
    attemptsLeft: { type: Number, required: true },
    lastSentAt: { type: Date, required: true },
    // Nombre d'envois dans la fenêtre d'une heure qui commence à windowStart.
    sendCount: { type: Number, default: 1 },
    windowStart: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
});

// Supprimé une heure après l'expiration du code, pour garder le compteur d'envois sur la fenêtre.
otpChallengeSchema.index({ windowStart: 1 }, { expireAfterSeconds: 2 * 60 * 60 });

module.exports = mongoose.model('OtpChallenge', otpChallengeSchema);
