const mongoose = require('mongoose');

// Inscription à la waitlist du pilote (flow 2 : landing, waitlist, parrainage).
const waitingUserSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    // Numéro WhatsApp au format international : +237 suivi de 9 chiffres.
    phone: { type: String, required: true, unique: true, trim: true, match: [/^\+2376\d{8}$/, 'Numéro invalide'] },
    email: { type: String, lowercase: true, trim: true, match: [/^\S+@\S+\.\S+$/, 'Email invalide'] },
    profile: { type: String, enum: ['menage', 'entreprise', 'collecteur'], required: true, default: 'menage' },
    quartier: { type: String, required: true, trim: true, maxlength: 60 },
    // Clé de regroupement du quartier, sans accents ni casse (« Bépanda » = « bepanda »).
    quartierKey: { type: String, required: true, index: true },
    consentWhatsapp: { type: Boolean, required: true },
    // Position partagée volontairement depuis le navigateur, arrondie à environ 100 m.
    location: {
        lat: { type: Number, min: -90, max: 90 },
        lng: { type: Number, min: -180, max: 180 },
        accuracy: { type: Number, min: 0 },
    },
    // Code de parrainage propre à cette personne, utilisé dans son lien d'invitation.
    referralCode: { type: String, required: true, unique: true },
    // Code du parrain, s'il y en a un.
    referredBy: { type: String, index: true },
    referralsCount: { type: Number, default: 0 },
    registeredAt: { type: Date, default: Date.now },
});

// L'e-mail est facultatif : l'unicité ne porte que sur les e-mails renseignés.
waitingUserSchema.index(
    { email: 1 },
    { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
);

module.exports = mongoose.model('WaitingUser', waitingUserSchema);
