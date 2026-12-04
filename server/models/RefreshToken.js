const mongoose = require('mongoose');

// Jeton de rafraîchissement d'une session. Seule son empreinte est stockée.
// À chaque renouvellement, le jeton est remplacé (rotation) ; `family` relie les jetons
// successifs d'une même connexion, pour tout révoquer si un ancien jeton est rejoué.
const refreshTokenSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    userAgent: { type: String, maxlength: 300 },
    // Faux quand « Rester connecté » est décoché : la session s'arrête à la fermeture du navigateur.
    persistent: { type: Boolean, default: true },
    revokedAt: Date,
    expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RefreshToken', refreshTokenSchema);
