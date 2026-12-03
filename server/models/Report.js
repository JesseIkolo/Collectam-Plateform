const mongoose = require('mongoose');

// Signalement Instawaste d'un dépôt sauvage (flow 3).
const TYPES = ['menagers', 'plastiques', 'encombrants', 'gravats', 'vegetaux', 'electroniques', 'dangereux'];
const VOLUMES = ['sacs', 'brouette', 'camion'];
const PLACES = ['voie_publique', 'caniveau', 'ecole'];
const HAZARDS = ['medical', 'chimique', 'piles', 'inconnu'];
// en_verification → valide → assigne → nettoye ; ou rejete / doublon.
const STATUSES = ['en_verification', 'valide', 'assigne', 'nettoye', 'rejete', 'doublon'];
// Statuts visibles sur la carte publique : un signalement n'y apparaît qu'après vérification.
const PUBLIC_STATUSES = ['valide', 'assigne', 'nettoye'];
// Statuts d'un dépôt encore présent, pour la détection des doublons.
const OPEN_STATUSES = ['en_verification', 'valide', 'assigne'];

const reportSchema = new mongoose.Schema({
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    location: {
        type: { type: String, enum: ['Point'], required: true, default: 'Point' },
        coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    // Précision annoncée par l'appareil, en mètres ; 0 quand le repère a été placé à la main.
    accuracy: { type: Number, min: 0, default: 0 },
    quartier: { type: String, trim: true, maxlength: 60 },
    landmark: { type: String, trim: true, maxlength: 160 },
    photos: { type: [String], validate: [(v) => v.length >= 1 && v.length <= 3, 'Une à trois photos'] },
    types: { type: [{ type: String, enum: TYPES }], validate: [(v) => v.length >= 1, 'Au moins un type'] },
    volume: { type: String, enum: VOLUMES, required: true },
    place: { type: String, enum: PLACES },
    hazard: { type: String, enum: HAZARDS },
    comment: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: STATUSES, default: 'en_verification', index: true },
    // Motif affiché à la personne quand le signalement est rejeté.
    rejectionReason: { type: String, trim: true, maxlength: 200 },
    duplicateOf: { type: mongoose.Schema.Types.ObjectId, ref: 'Report' },
    // Personnes qui ont confirmé voir le même dépôt.
    confirmations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
}, { timestamps: true });

reportSchema.index({ location: '2dsphere' });

const Report = mongoose.model('Report', reportSchema);
module.exports = Object.assign(Report, { TYPES, VOLUMES, PLACES, HAZARDS, STATUSES, PUBLIC_STATUSES, OPEN_STATUSES });
