const Joi = require('joi');
const mongoose = require('mongoose');
const Dossier = require('../models/CollectorDossier');
const User = require('../models/User');
const storage = require('../services/storageService');
const messageService = require('../services/messageService');
const { normalizeCameroonPhone } = require('../utils/phone');

// Dossier collecteur (flow 1, écrans A7 et A8 ; flow 13, écran R2).
// Le collecteur dépose quatre photos, son véhicule et son compte Mobile Money, puis envoie le tout.
// L'équipe approuve, demande une correction ou rejette. Les photos sont privées : elles ne sortent
// que par les routes ci-dessous, pour leur propriétaire et pour l'équipe.

const { DOCUMENTS, VEHICLES, OPERATORS, EDITABLE } = Dossier;
const FOLDER = 'dossiers';
// Files visibles par l'équipe : un brouillon n'a pas été envoyé, il ne la regarde pas.
const STAFF_STATUSES = ['envoye', 'a_completer', 'valide', 'rejete'];
const NOTICE_TTL_MS = 72 * 60 * 60 * 1000;
const PHONE_MESSAGE = 'Indiquez un numéro camerounais à 9 chiffres, par exemple 6 99 12 34 56.';

const serverError = (res, scope, err) => {
    console.error(`[Dossier][${scope}]`, err);
    res.status(500).json({ message: 'Erreur serveur' });
};

const momoOf = (dossier) => (dossier.momo && dossier.momo.number ? { operator: dossier.momo.operator, number: dossier.momo.number, holder: dossier.momo.holder } : null);

// Ce qu'il manque avant de pouvoir envoyer le dossier. Une photo à refaire compte comme manquante.
const missingOf = (dossier) => {
    const missing = DOCUMENTS.filter((kind) => {
        const doc = dossier.documents && dossier.documents[kind];
        return !doc || doc.redo;
    });
    if (!dossier.vehicleType) missing.push('vehicleType');
    if (!momoOf(dossier)) missing.push('momo');
    return missing;
};

// Les clés de stockage ne sortent jamais : une photo se lit par sa route, avec la session.
const documentsOf = (dossier) => Object.fromEntries(DOCUMENTS.map((kind) => {
    const doc = dossier.documents && dossier.documents[kind];
    return [kind, doc ? { at: doc.at, redo: doc.redo || undefined } : null];
}));

// Dossier vu par son propriétaire. Sans dossier, un brouillon vide (ou « validé » si l'équipe
// a validé le compte avant l'arrivée de cet écran).
const ownView = (dossier, user) => {
    if (!dossier) {
        return { status: user.collectorVerifiedAt ? 'valide' : 'brouillon', documents: Object.fromEntries(DOCUMENTS.map((k) => [k, null])), vehicleType: null, momo: null, missing: [...DOCUMENTS, 'vehicleType', 'momo'] };
    }
    return {
        status: dossier.status,
        documents: documentsOf(dossier),
        vehicleType: dossier.vehicleType || null,
        momo: momoOf(dossier),
        missing: missingOf(dossier),
        submittedAt: dossier.submittedAt,
        reviewedAt: dossier.reviewedAt,
        message: ['a_completer', 'rejete'].includes(dossier.status) ? dossier.message : undefined,
    };
};

// Dossier vu par l'équipe, avec le compte de son auteur.
const staffView = (dossier) => {
    const user = dossier.user && dossier.user._id ? dossier.user : null;
    return {
        id: dossier._id,
        status: dossier.status,
        documents: documentsOf(dossier),
        vehicleType: dossier.vehicleType || null,
        momo: momoOf(dossier),
        submittedAt: dossier.submittedAt,
        reviewedAt: dossier.reviewedAt,
        message: dossier.message,
        collector: user ? { name: user.name, phone: user.phone, phoneVerified: Boolean(user.phoneVerifiedAt), quartier: user.quartier, createdAt: user.createdAt } : null,
    };
};

// Le dossier du collecteur connecté, créé au premier dépôt. Deux dépôts simultanés : le second relit.
const ensure = async (userId) => {
    try {
        return await Dossier.findOneAndUpdate({ user: userId }, { $setOnInsert: { user: userId } }, { upsert: true, new: true });
    } catch (err) {
        if (err.code === 11000) return Dossier.findOne({ user: userId });
        throw err;
    }
};

// Un dossier envoyé, validé ou rejeté ne se modifie plus ; un compte déjà validé n'a rien à déposer.
const frozen = (dossier, user) => Boolean(user.collectorVerifiedAt) || Boolean(dossier && !EDITABLE.includes(dossier.status));
const locked = (res) => res.status(409).json({ message: 'Votre dossier ne peut plus être modifié.', reason: 'locked' });

const sendImage = async (res, key) => {
    const file = key ? await storage.readPrivate(key) : null;
    if (!file) return res.status(404).json({ message: 'Document introuvable' });
    // Pièce d'identité : ni cache partagé, ni copie conservée par le navigateur.
    res.set({ 'Content-Type': file.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.send(file.buffer);
};

exports.mine = async (req, res) => {
    try {
        const dossier = await Dossier.findOne({ user: req.user._id });
        return res.json({ dossier: ownView(dossier, req.user) });
    } catch (err) {
        return serverError(res, 'Mine', err);
    }
};

// Dépose ou remplace une photo. Chaque photo part seule : une coupure ne fait perdre que celle en cours.
exports.upload = async (req, res) => {
    let saved;
    try {
        const { kind } = req.params;
        if (!DOCUMENTS.includes(kind)) return res.status(404).json({ message: 'Document inconnu' });
        if (!req.file || !storage.detectImage(req.file.buffer)) return res.status(400).json({ message: 'Ajoutez une photo JPEG, PNG ou WebP.', reason: 'photo' });
        if (frozen(null, req.user)) return locked(res);
        const dossier = await ensure(req.user._id);
        if (frozen(dossier, req.user)) return locked(res);
        saved = await storage.savePrivateImage(FOLDER, req.file.buffer);
        const previous = dossier.documents[kind] && dossier.documents[kind].file;
        dossier.documents[kind] = { file: saved, at: new Date() };
        await dossier.save();
        if (previous) await storage.removePrivate(previous).catch(() => {});
        return res.status(201).json({ dossier: ownView(dossier, req.user) });
    } catch (err) {
        if (saved) await storage.removePrivate(saved).catch(() => {});
        return serverError(res, 'Upload', err);
    }
};

exports.ownDocument = async (req, res) => {
    try {
        if (!DOCUMENTS.includes(req.params.kind)) return res.status(404).json({ message: 'Document inconnu' });
        const dossier = await Dossier.findOne({ user: req.user._id });
        const doc = dossier && dossier.documents[req.params.kind];
        return await sendImage(res, doc && doc.file);
    } catch (err) {
        return serverError(res, 'OwnDocument', err);
    }
};

const updateSchema = Joi.object({
    vehicleType: Joi.string().valid(...VEHICLES),
    momo: Joi.object({
        operator: Joi.string().valid(...OPERATORS).required(),
        number: Joi.string().required(),
        holder: Joi.string().trim().min(2).max(100).required(),
    }),
}).min(1);

exports.update = async (req, res) => {
    try {
        const { value, error } = updateSchema.validate(req.body || {}, { stripUnknown: true });
        if (error) return res.status(400).json({ message: 'Informations manquantes ou invalides.', reason: 'invalid', field: error.details[0].path.join('.') });
        let number;
        if (value.momo) {
            number = normalizeCameroonPhone(value.momo.number);
            if (!number) return res.status(400).json({ message: PHONE_MESSAGE, reason: 'number', errors: { number: PHONE_MESSAGE } });
        }
        if (frozen(null, req.user)) return locked(res);
        const dossier = await ensure(req.user._id);
        if (frozen(dossier, req.user)) return locked(res);
        if (value.vehicleType) dossier.vehicleType = value.vehicleType;
        if (value.momo) dossier.momo = { operator: value.momo.operator, number, holder: value.momo.holder };
        await dossier.save();
        return res.json({ dossier: ownView(dossier, req.user) });
    } catch (err) {
        return serverError(res, 'Update', err);
    }
};

exports.submit = async (req, res) => {
    try {
        const dossier = await Dossier.findOne({ user: req.user._id });
        if (frozen(dossier, req.user)) return locked(res);
        const missing = dossier ? missingOf(dossier) : [...DOCUMENTS, 'vehicleType', 'momo'];
        if (missing.length) return res.status(400).json({ message: 'Votre dossier est incomplet.', reason: 'incomplete', missing });
        dossier.status = 'envoye';
        dossier.submittedAt = new Date();
        dossier.message = undefined;
        dossier.reviewedBy = undefined;
        dossier.reviewedAt = undefined;
        await dossier.save();
        return res.json({ dossier: ownView(dossier, req.user) });
    } catch (err) {
        return serverError(res, 'Submit', err);
    }
};

// File de l'équipe : les dossiers envoyés, du plus ancien au plus récent.
exports.list = async (req, res) => {
    try {
        const status = STAFF_STATUSES.includes(req.query.status) ? req.query.status : 'envoye';
        const [dossiers, grouped] = await Promise.all([
            Dossier.find({ status })
                .sort(status === 'envoye' ? { submittedAt: 1 } : { reviewedAt: -1 })
                .limit(50)
                .populate('user', 'name phone phoneVerifiedAt quartier createdAt'),
            Dossier.aggregate([{ $match: { status: { $in: STAFF_STATUSES } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
        ]);
        const counts = Object.fromEntries(STAFF_STATUSES.map((s) => [s, 0]));
        grouped.forEach((g) => { counts[g._id] = g.count; });
        return res.json({ dossiers: dossiers.map(staffView), counts });
    } catch (err) {
        return serverError(res, 'List', err);
    }
};

exports.document = async (req, res) => {
    try {
        if (!DOCUMENTS.includes(req.params.kind) || !mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Document introuvable' });
        // Un brouillon n'a pas été envoyé : ses photos ne sont pas encore pour l'équipe.
        const dossier = await Dossier.findOne({ _id: req.params.id, status: { $in: STAFF_STATUSES } });
        const doc = dossier && dossier.documents[req.params.kind];
        return await sendImage(res, doc && doc.file);
    } catch (err) {
        return serverError(res, 'Document', err);
    }
};

const reviewSchema = Joi.object({
    decision: Joi.string().valid('approve', 'request', 'reject').required(),
    // Lu par le collecteur : ce qu'il faut corriger, ou le motif du rejet.
    message: Joi.when('decision', { is: 'approve', then: Joi.forbidden(), otherwise: Joi.string().trim().min(5).max(300).required() }),
    // Photos à refaire, pour une demande de correction.
    documents: Joi.when('decision', { is: 'request', then: Joi.array().items(Joi.string().valid(...DOCUMENTS)).unique().default([]), otherwise: Joi.forbidden() }),
});

const TEMPLATES = { approve: 'dossierApproved', request: 'dossierToComplete', reject: 'dossierRejected' };
const NEXT = { approve: 'valide', request: 'a_completer', reject: 'rejete' };

exports.review = async (req, res) => {
    try {
        const { value, error } = reviewSchema.validate(req.body || {}, { stripUnknown: true });
        if (error) return res.status(400).json({ message: 'Décision invalide : un message d’au moins 5 caractères est demandé.', reason: 'invalid' });
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Dossier introuvable' });

        const set = { status: NEXT[value.decision], reviewedBy: req.user._id, reviewedAt: new Date() };
        const unset = {};
        if (value.decision === 'approve') unset.message = '';
        else set.message = value.message;
        (value.documents || []).forEach((kind) => { set[`documents.${kind}.redo`] = true; });

        // Une seule décision par envoi : la transition part de « envoyé », de façon atomique.
        const filter = { _id: req.params.id, status: 'envoye' };
        (value.documents || []).forEach((kind) => { filter[`documents.${kind}.file`] = { $exists: true }; });
        const dossier = await Dossier.findOneAndUpdate(filter, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { new: true });
        if (!dossier) {
            const exists = await Dossier.exists({ _id: req.params.id });
            return exists
                ? res.status(409).json({ message: 'Ce dossier n’attend plus de décision.', reason: 'not_pending' })
                : res.status(404).json({ message: 'Dossier introuvable' });
        }

        // La validation ouvre les missions ; toute autre décision les ferme.
        const user = await User.findByIdAndUpdate(
            dossier.user,
            value.decision === 'approve' ? { $set: { collectorVerifiedAt: set.reviewedAt } } : { $unset: { collectorVerifiedAt: '' } },
            { new: true },
        );
        if (user) {
            // Le message prévient ; la décision reste enregistrée même s'il ne part pas.
            await messageService.send({ kind: 'dossier', phone: user.phone, template: TEMPLATES[value.decision], lang: user.lang, ttlMs: NOTICE_TTL_MS })
                .catch((err) => console.error('[Dossier][Notice]', err));
        }
        return res.json({ dossier: { id: dossier._id, status: dossier.status } });
    } catch (err) {
        return serverError(res, 'Review', err);
    }
};
