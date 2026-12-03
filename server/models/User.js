const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        trim: true,
        minlength: 2,
        maxlength: 100,
    },
    nickname: {
        type: String,
        trim: true,
        minlength: 3,
        maxlength: 30
    },
    firstName: {
        type: String,
        trim: true,
        minlength: 2,
        maxlength: 50,
    },
    lastName: {
        type: String,
        trim: true,
        minlength: 2,
        maxlength: 50,
    },
    username: {
        type: String,
        trim: true,
        unique: true,
        sparse: true,
        minlength: 3,
        maxlength: 30,
        match: [/^[a-zA-Z0-9_.-]+$/, 'Nom d\'utilisateur invalide'],
        // non requis au niveau du modèle (la route d'inscription l'exige), mais unique
    },
    email: {
        type: String,
        lowercase: true,
        trim: true,
        match: [/^\S+@\S+\.\S+$/, 'Email invalide'],
    },
    password: {
        type: String,
        minlength: 8,
        select: false,
    },
    // Empreintes des trois derniers mots de passe, pour refuser leur réutilisation.
    passwordHistory: { type: [String], select: false, default: undefined },
    // Échecs de mot de passe consécutifs, et verrou temporaire après cinq échecs.
    loginFailures: { type: Number, default: 0 },
    lockedUntil: Date,
    role: {
        type: String,
        enum: ['user', 'collector', 'manager', 'admin'],
        default: 'user',
    },
    phone: {
        type: String,
        required: true,
        unique: true,
        trim: true,
    },
    // Renseigné quand le numéro a été confirmé par un code.
    phoneVerifiedAt: Date,
    // Profil choisi à l'inscription mobile (écran A2).
    profile: { type: String, enum: ['menage', 'entreprise', 'collecteur'] },
    // Dossier collecteur validé par l'équipe (pièce d'identité, véhicule). Sans cette date, aucune mission.
    collectorVerifiedAt: Date,
    quartier: { type: String, trim: true, maxlength: 60 },
    // Point de repère, indispensable quand la rue n'a pas de nom.
    landmark: { type: String, trim: true, maxlength: 160 },
    // Position partagée volontairement, arrondie à environ 100 m.
    location: {
        lat: { type: Number, min: -90, max: 90 },
        lng: { type: Number, min: -180, max: 180 },
        accuracy: { type: Number, min: 0 },
    },
    lang: { type: String, enum: ['fr', 'en', 'es'], default: 'fr' },
    otp: {
        code: String,
        expiresAt: Date,
    },
    isActive: {
        type: Boolean,
        default: true,
    },
    avatarUrl: String,
    type: {
        type: String,
        enum: ['domestique', 'entreprise'],
        required: true,
        default: 'domestique',
    },
}, { timestamps: true });

// L'e-mail est facultatif (inscription par téléphone) : l'unicité ne porte que sur les e-mails renseignés.
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });

// Hash du mot de passe avant sauvegarde
userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    this.password = await bcrypt.hash(this.password, 10);
    next();
});

// Méthode pour vérifier le mot de passe
userSchema.methods.comparePassword = function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema); 