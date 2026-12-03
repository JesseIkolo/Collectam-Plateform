const Joi = require('joi');
const mongoose = require('mongoose');
const Report = require('../models/Report');
const storage = require('../services/storageService');

const DUPLICATE_RADIUS_M = 50;
const STAFF_RADIUS_MAX_M = 200;
const DAILY_LIMIT = 10;
// Une preuve de nettoyage n'est acceptée qu'à 50 m au plus du dépôt.
const PROOF_RADIUS_M = 50;
// Missions qu'un collecteur peut tenir en même temps : au-delà, il en prive les autres.
const MAX_ACTIVE_MISSIONS = 3;
const STAFF = ['manager', 'admin'];

const serverError = (res, scope, err) => {
    console.error(`[Reports][${scope}]`, err);
    res.status(500).json({ message: 'Erreur serveur' });
};

const dataSchema = Joi.object({
    lat: Joi.number().min(-90).max(90).required(),
    lng: Joi.number().min(-180).max(180).required(),
    accuracy: Joi.number().min(0).max(100000).default(0),
    quartier: Joi.string().trim().max(60).allow('', null),
    landmark: Joi.string().trim().max(160).allow('', null),
    types: Joi.array().items(Joi.string().valid(...Report.TYPES)).min(1).unique().required(),
    volume: Joi.string().valid(...Report.VOLUMES).required(),
    place: Joi.string().valid(...Report.PLACES).allow('', null),
    hazard: Joi.string().valid(...Report.HAZARDS).allow('', null),
    comment: Joi.string().trim().max(500).allow('', null),
});

// « Ibrahim T. » : l'auteur du signalement n'a pas à connaître le nom complet du collecteur.
const shortName = (name) => {
    const [first, ...rest] = String(name || '').trim().split(/\s+/);
    if (!first) return undefined;
    return rest.length ? `${first} ${rest[rest.length - 1][0].toUpperCase()}.` : first;
};

const view = (report, viewer) => {
    const mine = viewer && String(report.reporter) === String(viewer._id);
    const [lng, lat] = report.location.coordinates;
    return {
        id: report.id,
        lat,
        lng,
        quartier: report.quartier,
        landmark: report.landmark,
        photos: report.photos.map(storage.url),
        types: report.types,
        volume: report.volume,
        place: report.place,
        hazard: report.hazard,
        comment: report.comment,
        status: report.status,
        rejectionReason: report.status === 'rejete' ? report.rejectionReason : undefined,
        confirmations: report.confirmations.length,
        mine,
        createdAt: report.createdAt,
        // Photo « après », montrée une fois le nettoyage vérifié par l'équipe.
        cleaned: report.status === 'nettoye' && report.proof.photo
            ? { photo: storage.url(report.proof.photo), at: report.cleanedAt || report.proof.at, by: shortName(report.assignedTo && report.assignedTo.name) }
            : undefined,
        feedback: report.feedback.at ? { complete: report.feedback.complete } : undefined,
    };
};

// Ce que tout le monde peut lire d'un signalement vérifié. Ni photo (visages et plaques non floutés),
// ni auteur, ni texte libre : le repère et le commentaire peuvent désigner quelqu'un.
const publicView = (report) => ({
    id: report.id,
    lat: report.location.coordinates[1],
    lng: report.location.coordinates[0],
    types: report.types,
    volume: report.volume,
    place: report.place,
    status: report.status,
    quartier: report.quartier,
    confirmations: report.confirmations.length,
    createdAt: report.createdAt,
});

// Efface des champs d'un signalement, sous-champ par sous-champ pour les objets imbriqués.
const PROOF_FIELDS = ['proof.photo', 'proof.distance', 'proof.accuracy', 'proof.at', 'proof.refusal', 'proof.reviewedBy', 'proof.reviewedAt'];
const MISSION_FIELDS = ['assignedTo', 'assignedAt', 'cleanedAt', 'feedback.complete', 'feedback.at', ...PROOF_FIELDS];
const clear = (report, fields) => { for (const path of fields) report.set(path, undefined); };

const near = (lat, lng, meters) => ({
    location: { $nearSphere: { $geometry: { type: 'Point', coordinates: [lng, lat] }, $maxDistance: meters } },
});

const distanceM = (a, b) => {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
    return Math.round(6371000 * 2 * Math.asin(Math.sqrt(h)));
};

exports.create = async (req, res) => {
    const saved = [];
    try {
        let raw;
        try {
            raw = JSON.parse(req.body.data || '{}');
        } catch {
            return res.status(400).json({ message: 'Données du signalement illisibles.', reason: 'data' });
        }
        const { value, error } = dataSchema.validate(raw, { abortEarly: false, stripUnknown: true });
        const errors = {};
        if (error) for (const d of error.details) errors[d.path[0]] = 'Valeur manquante ou invalide.';
        const files = req.files || [];
        if (files.length < 1) errors.photos = 'Ajoutez au moins une photo.';
        else if (files.some((f) => !storage.detectImage(f.buffer))) errors.photos = 'Seules les photos JPEG, PNG ou WebP sont acceptées.';
        if (value && value.types && value.types.includes('dangereux') && !value.hazard) errors.hazard = 'Précisez de quel déchet dangereux il s’agit.';
        if (Object.keys(errors).length) return res.status(400).json({ message: 'Certains champs sont à corriger.', errors });

        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        if (await Report.countDocuments({ reporter: req.user._id, createdAt: { $gt: since } }) >= DAILY_LIMIT) {
            return res.status(429).json({ message: 'Vous avez atteint la limite de signalements pour aujourd’hui.', reason: 'limit' });
        }

        for (const file of files) saved.push(await storage.saveImage('reports', file.buffer));
        const report = await Report.create({
            reporter: req.user._id,
            location: { type: 'Point', coordinates: [value.lng, value.lat] },
            accuracy: Math.round(value.accuracy),
            quartier: value.quartier || undefined,
            landmark: value.landmark || undefined,
            photos: saved,
            types: value.types,
            volume: value.volume,
            place: value.place || undefined,
            hazard: value.types.includes('dangereux') ? value.hazard : undefined,
            comment: value.comment || undefined,
        });
        return res.status(201).json({ report: view(report, req.user) });
    } catch (err) {
        // Pas de signalement créé : les photos déjà écrites ne doivent pas rester orphelines.
        await Promise.all(saved.map((key) => storage.remove(key).catch(() => {})));
        return serverError(res, 'Create', err);
    }
};

// Dépôts encore présents à moins de 50 m, pour proposer de confirmer plutôt que de doubler.
exports.nearby = async (req, res) => {
    try {
        const lat = Number(req.query.lat);
        const lng = Number(req.query.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            return res.status(400).json({ message: 'Position invalide.' });
        }
        // L'équipe cherche plus large pour rattacher un doublon : jusqu'à 200 m.
        const staff = STAFF.includes(req.user.role);
        const asked = Number(req.query.radius);
        const radius = staff && Number.isFinite(asked) ? Math.min(Math.max(asked, DUPLICATE_RADIUS_M), STAFF_RADIUS_MAX_M) : DUPLICATE_RADIUS_M;
        const found = await Report.find({ ...near(lat, lng, radius), status: { $in: Report.OPEN_STATUSES } }).limit(staff ? 10 : 3);
        return res.json({
            reports: found.map((r) => ({
                id: r.id,
                quartier: r.quartier,
                types: r.types,
                status: r.status,
                confirmations: r.confirmations.length,
                createdAt: r.createdAt,
                distance: distanceM({ lat, lng }, { lat: r.location.coordinates[1], lng: r.location.coordinates[0] }),
                mine: String(r.reporter) === String(req.user._id),
            })),
        });
    } catch (err) {
        return serverError(res, 'Nearby', err);
    }
};

exports.confirm = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Signalement introuvable' });
        const report = await Report.findOne({ _id: req.params.id, status: { $in: Report.OPEN_STATUSES } });
        if (!report) return res.status(404).json({ message: 'Signalement introuvable' });
        if (String(report.reporter) === String(req.user._id)) return res.status(400).json({ message: 'C’est votre propre signalement.', reason: 'own' });
        // « already » : la personne avait déjà confirmé ce dépôt, le compte ne bouge pas.
        const already = report.confirmations.some((id) => String(id) === String(req.user._id));
        await Report.updateOne({ _id: report._id }, { $addToSet: { confirmations: req.user._id } });
        const fresh = await Report.findById(report._id);
        return res.json({ confirmations: fresh.confirmations.length, already });
    } catch (err) {
        return serverError(res, 'Confirm', err);
    }
};

exports.mine = async (req, res) => {
    try {
        const reports = await Report.find({ reporter: req.user._id }).sort({ createdAt: -1 }).limit(100).populate('assignedTo', 'name');
        return res.json({ reports: reports.map((r) => view(r, req.user)) });
    } catch (err) {
        return serverError(res, 'Mine', err);
    }
};

exports.get = async (req, res) => {
    try {
        const report = mongoose.isValidObjectId(req.params.id) ? await Report.findById(req.params.id).populate('assignedTo', 'name') : null;
        const full = report && (String(report.reporter) === String(req.user._id) || STAFF.includes(req.user.role));
        if (!report || (!full && !Report.PUBLIC_STATUSES.includes(report.status))) return res.status(404).json({ message: 'Signalement introuvable' });
        // Les autres comptes n'en lisent pas plus que la carte publique.
        return res.json({ report: full ? view(report, req.user) : { ...publicView(report), mine: false } });
    } catch (err) {
        return serverError(res, 'Get', err);
    }
};

// Carte publique : uniquement les signalements vérifiés, sans photo ni auteur.
exports.map = async (req, res) => {
    try {
        const visible = { status: { $in: Report.PUBLIC_STATUSES } };
        const [reports, reported, cleaned, quartiers] = await Promise.all([
            Report.find(visible).sort({ createdAt: -1 }).limit(500).select('location types status quartier createdAt'),
            Report.countDocuments(visible),
            Report.countDocuments({ status: 'nettoye' }),
            Report.distinct('quartier', { ...visible, quartier: { $nin: [null, ''] } }),
        ]);
        res.set('Cache-Control', 'public, max-age=60');
        return res.json({
            reports: reports.map((r) => ({ id: r.id, lat: r.location.coordinates[1], lng: r.location.coordinates[0], types: r.types, status: r.status, quartier: r.quartier, createdAt: r.createdAt })),
            stats: { reported, cleaned, quartiers: quartiers.length },
        });
    } catch (err) {
        return serverError(res, 'Map', err);
    }
};

// Fiche publique d'un point de la carte.
exports.mapPoint = async (req, res) => {
    try {
        const report = mongoose.isValidObjectId(req.params.id) ? await Report.findOne({ _id: req.params.id, status: { $in: Report.PUBLIC_STATUSES } }) : null;
        if (!report) return res.status(404).json({ message: 'Signalement introuvable' });
        res.set('Cache-Control', 'public, max-age=60');
        return res.json({ report: publicView(report) });
    } catch (err) {
        return serverError(res, 'MapPoint', err);
    }
};

// --- Modération (équipe Collectam) ---
const PROOF_PENDING = { status: 'assigne', 'proof.photo': { $exists: true } };
const CONTESTED = { status: 'nettoye', 'feedback.complete': false };

exports.list = async (req, res) => {
    try {
        const status = Report.STATUSES.includes(req.query.status) ? req.query.status : 'en_verification';
        // File à part : les photos « après » qui attendent la vérification de l'équipe, la plus ancienne d'abord.
        const proofs = req.query.queue === 'preuves';
        const [found, byStatus, proofCount, contestedCount] = await Promise.all([
            Report.find(proofs ? PROOF_PENDING : { status }).sort(proofs ? { 'proof.at': 1 } : { createdAt: 1 }).limit(100).populate('reporter', 'name profile').populate('assignedTo', 'name'),
            Report.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
            Report.countDocuments(PROOF_PENDING),
            Report.countDocuments(CONTESTED),
        ]);
        // Un nettoyage contesté par l'auteur passe en tête de sa file.
        const contested = (r) => r.status === 'nettoye' && r.feedback.complete === false;
        const reports = [...found.filter(contested), ...found.filter((r) => !contested(r))];
        // Historique de chaque auteur : combien de signalements, combien retenus par l'équipe.
        const authors = [...new Set(reports.filter((r) => r.reporter).map((r) => String(r.reporter._id)))].map((id) => new mongoose.Types.ObjectId(id));
        const history = await Report.aggregate([
            { $match: { reporter: { $in: authors } } },
            { $group: { _id: '$reporter', total: { $sum: 1 }, validated: { $sum: { $cond: [{ $in: ['$status', Report.PUBLIC_STATUSES] }, 1, 0] } } } },
        ]);
        const historyOf = new Map(history.map((h) => [String(h._id), { total: h.total, validated: h.validated }]));
        const counts = Object.fromEntries(Report.STATUSES.map((s) => [s, 0]));
        for (const row of byStatus) if (row._id in counts) counts[row._id] = row.count;
        return res.json({
            reports: reports.map((r) => ({
                ...view(r, null),
                accuracy: r.accuracy,
                // Le numéro de l'auteur ne sert pas à la décision : il n'est pas transmis.
                reporter: r.reporter ? { name: r.reporter.name, profile: r.reporter.profile, ...(historyOf.get(String(r.reporter._id)) || { total: 0, validated: 0 }) } : null,
                collector: r.assignedTo ? { name: r.assignedTo.name } : null,
                proof: r.proof.photo ? { photo: storage.url(r.proof.photo), distance: r.proof.distance, accuracy: r.proof.accuracy, at: r.proof.at } : null,
            })),
            counts,
            proofs: proofCount,
            contested: contestedCount,
        });
    } catch (err) {
        return serverError(res, 'List', err);
    }
};

const reviewSchema = Joi.object({
    status: Joi.string().valid('valide', 'rejete', 'doublon', 'assigne', 'nettoye').required(),
    reason: Joi.string().trim().max(200).when('status', { is: 'rejete', then: Joi.required(), otherwise: Joi.allow('', null) }),
    duplicateOf: Joi.string().when('status', { is: 'doublon', then: Joi.required(), otherwise: Joi.allow('', null) }),
});

exports.review = async (req, res) => {
    try {
        const { value, error } = reviewSchema.validate(req.body || {}, { stripUnknown: true });
        if (error) return res.status(400).json({ message: 'Décision incomplète : un rejet demande un motif, un doublon le signalement d’origine.', reason: 'data' });
        const report = mongoose.isValidObjectId(req.params.id) ? await Report.findById(req.params.id) : null;
        if (!report) return res.status(404).json({ message: 'Signalement introuvable' });
        if (value.status === 'doublon') {
            const original = mongoose.isValidObjectId(value.duplicateOf) && value.duplicateOf !== report.id ? await Report.findById(value.duplicateOf) : null;
            if (!original) return res.status(400).json({ message: 'Signalement d’origine introuvable.', reason: 'data' });
            report.duplicateOf = original._id;
            // L'auteur du doublon compte comme une confirmation du signalement d'origine.
            await Report.updateOne({ _id: original._id }, { $addToSet: { confirmations: report.reporter } });
        }
        // Rouvert (retour à « validé ») : la mission précédente et sa preuve ne valent plus, un collecteur peut le reprendre.
        const stale = value.status === 'valide' ? report.proof.photo : null;
        if (value.status === 'valide') clear(report, MISSION_FIELDS);
        report.status = value.status;
        report.rejectionReason = value.status === 'rejete' ? value.reason : undefined;
        report.reviewedBy = req.user._id;
        report.reviewedAt = new Date();
        await report.save();
        if (stale) await storage.remove(stale).catch(() => {});
        return res.json({ report: view(report, null) });
    } catch (err) {
        return serverError(res, 'Review', err);
    }
};

const proofReviewSchema = Joi.object({
    decision: Joi.string().valid('accept', 'refuse').required(),
    reason: Joi.string().trim().min(5).max(200).when('decision', { is: 'refuse', then: Joi.required(), otherwise: Joi.allow('', null) }),
});

// L'équipe compare la photo « après » à la photo d'origine : acceptée, le dépôt passe à « nettoyé » ;
// refusée, le collecteur garde la mission et doit reprendre une photo.
exports.reviewProof = async (req, res) => {
    try {
        const { value, error } = proofReviewSchema.validate(req.body || {}, { stripUnknown: true });
        if (error) return res.status(400).json({ message: 'Décision incomplète : un refus demande un motif.', reason: 'data' });
        const report = mongoose.isValidObjectId(req.params.id) ? await Report.findOne({ _id: req.params.id, ...PROOF_PENDING }).populate('assignedTo', 'name') : null;
        if (!report) return res.status(404).json({ message: 'Aucune preuve à vérifier pour ce signalement.' });
        const refused = value.decision === 'refuse' ? report.proof.photo : null;
        if (refused) {
            clear(report, PROOF_FIELDS);
            report.proof.refusal = value.reason;
        } else {
            report.status = 'nettoye';
            report.cleanedAt = report.proof.at;
        }
        report.proof.reviewedBy = req.user._id;
        report.proof.reviewedAt = new Date();
        await report.save();
        // La photo refusée n'est plus liée à rien : elle est supprimée.
        if (refused) await storage.remove(refused).catch(() => {});
        return res.json({ report: view(report, null) });
    } catch (err) {
        return serverError(res, 'ReviewProof', err);
    }
};

// --- Missions Instawaste (collecteurs dont le dossier est validé) ---
exports.verifiedCollector = (req, res, next) => {
    if (req.user.collectorVerifiedAt) return next();
    return res.status(403).json({ message: 'Votre dossier collecteur n’est pas encore validé.', reason: 'unverified' });
};

const positionOf = (source) => {
    const lat = Number(source.lat);
    const lng = Number(source.lng);
    const given = source.lat !== undefined && source.lat !== '' && source.lng !== undefined && source.lng !== '';
    return given && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

// Avant d'accepter, un collecteur ne lit que la fiche publique et la distance.
const missionCard = (report, from) => ({
    ...publicView(report),
    distance: from ? distanceM(from, { lat: report.location.coordinates[1], lng: report.location.coordinates[0] }) : undefined,
});

// Mission acceptée : le repère et les photos d'origine servent à trouver le dépôt et à reprendre la même vue.
const missionView = (report, from) => ({
    ...missionCard(report, from),
    landmark: report.landmark,
    photos: report.photos.map(storage.url),
    assignedAt: report.assignedAt,
    // pending : photo envoyée, en cours de vérification ; refused : à reprendre, avec le motif.
    proof: report.proof.photo ? { status: 'pending', at: report.proof.at } : report.proof.refusal ? { status: 'refused', reason: report.proof.refusal } : null,
});

// Ni les déchets dangereux (réservés aux opérateurs agréés), ni ses propres signalements, ni ceux déjà refusés.
const openFor = (user) => ({ status: 'valide', types: { $ne: 'dangereux' }, reporter: { $ne: user._id }, declinedBy: { $ne: user._id } });

exports.missions = async (req, res) => {
    try {
        const from = positionOf(req.query);
        const open = openFor(req.user);
        const [current, available] = await Promise.all([
            Report.find({ status: 'assigne', assignedTo: req.user._id }).sort({ assignedAt: 1 }),
            // Avec une position : les plus proches d'abord. Sans : les plus anciennes d'abord.
            from ? Report.find({ ...open, ...near(from.lat, from.lng, 100000) }).limit(20) : Report.find(open).sort({ createdAt: 1 }).limit(20),
        ]);
        return res.json({ current: current.map((r) => missionView(r, from)), available: available.map((r) => missionCard(r, from)), max: MAX_ACTIVE_MISSIONS });
    } catch (err) {
        return serverError(res, 'Missions', err);
    }
};

exports.accept = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Mission introuvable' });
        if (await Report.countDocuments({ status: 'assigne', assignedTo: req.user._id }) >= MAX_ACTIVE_MISSIONS) {
            return res.status(409).json({ message: 'Terminez une mission avant d’en accepter une autre.', reason: 'full' });
        }
        // Une seule écriture : deux collecteurs ne peuvent pas prendre la même mission.
        const { declinedBy, ...open } = openFor(req.user);
        const report = await Report.findOneAndUpdate(
            { _id: req.params.id, ...open },
            { $set: { status: 'assigne', assignedTo: req.user._id, assignedAt: new Date() }, $unset: { proof: 1 }, $pull: { declinedBy: req.user._id } },
            { new: true },
        );
        if (!report) return res.status(409).json({ message: 'Cette mission n’est plus disponible.', reason: 'taken' });
        return res.json({ mission: missionView(report, null) });
    } catch (err) {
        return serverError(res, 'Accept', err);
    }
};

exports.decline = async (req, res) => {
    try {
        const done = mongoose.isValidObjectId(req.params.id)
            ? await Report.updateOne({ _id: req.params.id, status: 'valide' }, { $addToSet: { declinedBy: req.user._id } })
            : null;
        if (!done || !done.matchedCount) return res.status(404).json({ message: 'Mission introuvable' });
        return res.json({ declined: true });
    } catch (err) {
        return serverError(res, 'Decline', err);
    }
};

// Abandon d'une mission acceptée : le dépôt redevient disponible pour les autres collecteurs.
exports.release = async (req, res) => {
    try {
        const mine = { _id: req.params.id, status: 'assigne', assignedTo: req.user._id };
        const report = mongoose.isValidObjectId(req.params.id) ? await Report.findOne(mine) : null;
        if (!report) return res.status(404).json({ message: 'Mission introuvable' });
        // Une photo en cours de vérification : l'équipe tranche d'abord.
        if (report.proof.photo) return res.status(409).json({ message: 'Votre photo est en cours de vérification.', reason: 'pending' });
        await Report.updateOne(mine, { $set: { status: 'valide' }, $unset: { assignedTo: 1, assignedAt: 1, proof: 1 }, $addToSet: { declinedBy: req.user._id } });
        return res.json({ released: true });
    } catch (err) {
        return serverError(res, 'Release', err);
    }
};

const proofSchema = Joi.object({
    lat: Joi.number().min(-90).max(90).required(),
    lng: Joi.number().min(-180).max(180).required(),
    accuracy: Joi.number().min(0).max(100000).default(0),
});

// Preuve de nettoyage : une photo prise sur place. L'heure est celle du serveur.
exports.sendProof = async (req, res) => {
    let saved;
    try {
        const report = mongoose.isValidObjectId(req.params.id) ? await Report.findOne({ _id: req.params.id, status: 'assigne', assignedTo: req.user._id }) : null;
        if (!report) return res.status(404).json({ message: 'Mission introuvable' });
        if (report.proof.photo) return res.status(409).json({ message: 'Votre photo est déjà en cours de vérification.', reason: 'pending' });
        let raw;
        try {
            raw = JSON.parse(req.body.data || '{}');
        } catch {
            raw = null;
        }
        const { value, error } = proofSchema.validate(raw || {}, { stripUnknown: true });
        if (error) return res.status(400).json({ message: 'Position manquante ou invalide.', reason: 'position' });
        if (!req.file || !storage.detectImage(req.file.buffer)) return res.status(400).json({ message: 'Ajoutez une photo JPEG, PNG ou WebP.', reason: 'photo' });
        const distance = distanceM(value, { lat: report.location.coordinates[1], lng: report.location.coordinates[0] });
        if (distance > PROOF_RADIUS_M) {
            return res.status(422).json({ message: `Vous êtes à ${distance} m du dépôt : rapprochez-vous à ${PROOF_RADIUS_M} m au plus.`, reason: 'too_far', distance, max: PROOF_RADIUS_M });
        }
        saved = await storage.saveImage('proofs', req.file.buffer);
        clear(report, PROOF_FIELDS);
        report.proof.photo = saved;
        report.proof.distance = distance;
        report.proof.accuracy = Math.round(value.accuracy);
        report.proof.at = new Date();
        await report.save();
        return res.status(201).json({ mission: missionView(report, null) });
    } catch (err) {
        if (saved) await storage.remove(saved).catch(() => {});
        return serverError(res, 'Proof', err);
    }
};

// « Le nettoyage est-il complet ? » : la réponse de l'auteur. Un « non » remonte le dépôt en tête de la file de l'équipe.
exports.feedback = async (req, res) => {
    try {
        const complete = req.body && req.body.complete;
        if (typeof complete !== 'boolean') return res.status(400).json({ message: 'Réponse manquante.', reason: 'data' });
        const report = mongoose.isValidObjectId(req.params.id)
            ? await Report.findOne({ _id: req.params.id, reporter: req.user._id, status: 'nettoye' }).populate('assignedTo', 'name')
            : null;
        if (!report) return res.status(404).json({ message: 'Signalement introuvable' });
        report.feedback.complete = complete;
        report.feedback.at = new Date();
        await report.save();
        return res.json({ report: view(report, req.user) });
    } catch (err) {
        return serverError(res, 'Feedback', err);
    }
};
