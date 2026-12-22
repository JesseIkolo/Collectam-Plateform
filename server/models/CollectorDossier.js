const mongoose = require('mongoose');

// Dossier d'un collecteur (flow 1, écrans A7 et A8) : quatre photos, le véhicule et le compte
// Mobile Money. L'équipe le vérifie ; sa validation pose User.collectorVerifiedAt, qui ouvre les missions.
const DOCUMENTS = ['idFront', 'idBack', 'portrait', 'vehicle'];
const VEHICLES = ['pousse_pousse', 'tricycle', 'camion'];
const OPERATORS = ['mtn', 'orange'];
// brouillon → envoye → valide ; ou a_completer (retour au collecteur, qui corrige et renvoie) ; ou rejete.
const STATUSES = ['brouillon', 'envoye', 'a_completer', 'valide', 'rejete'];
// Statuts où le collecteur peut encore modifier son dossier.
const EDITABLE = ['brouillon', 'a_completer'];

const documentSchema = new mongoose.Schema({
    // Clé dans le stockage privé : elle ne sort jamais de l'API.
    file: { type: String, required: true },
    at: { type: Date, required: true },
    // L'équipe demande de refaire cette photo : le dossier ne peut pas repartir sans elle.
    redo: { type: Boolean, default: false },
}, { _id: false });

const dossierSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    status: { type: String, enum: STATUSES, default: 'brouillon', index: true },
    documents: {
        idFront: documentSchema,
        idBack: documentSchema,
        portrait: documentSchema,
        vehicle: documentSchema,
    },
    vehicleType: { type: String, enum: VEHICLES },
    // Compte sur lequel le collecteur recevra ses gains.
    momo: {
        operator: { type: String, enum: OPERATORS },
        number: { type: String, match: /^\+2376\d{8}$/ },
        holder: { type: String, trim: true, maxlength: 100 },
    },
    submittedAt: Date,
    // Message de l'équipe lu par le collecteur : ce qu'il faut corriger, ou le motif du rejet.
    message: { type: String, trim: true, maxlength: 300 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
}, { timestamps: true });

const CollectorDossier = mongoose.model('CollectorDossier', dossierSchema);
module.exports = Object.assign(CollectorDossier, { DOCUMENTS, VEHICLES, OPERATORS, STATUSES, EDITABLE });
