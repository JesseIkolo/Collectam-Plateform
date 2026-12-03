const Joi = require('joi');
const mongoose = require('mongoose');
const Report = require('../models/Report');
const storage = require('../services/storageService');

const DUPLICATE_RADIUS_M = 50;
const STAFF_RADIUS_MAX_M = 200;
const DAILY_LIMIT = 10;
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
        const reports = await Report.find({ reporter: req.user._id }).sort({ createdAt: -1 }).limit(100);
        return res.json({ reports: reports.map((r) => view(r, req.user)) });
    } catch (err) {
        return serverError(res, 'Mine', err);
    }
};

exports.get = async (req, res) => {
    try {
        const report = mongoose.isValidObjectId(req.params.id) ? await Report.findById(req.params.id) : null;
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
exports.list = async (req, res) => {
    try {
        const status = Report.STATUSES.includes(req.query.status) ? req.query.status : 'en_verification';
        const [reports, byStatus] = await Promise.all([
            Report.find({ status }).sort({ createdAt: 1 }).limit(100).populate('reporter', 'name profile'),
            Report.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        ]);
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
            })),
            counts,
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
        report.status = value.status;
        report.rejectionReason = value.status === 'rejete' ? value.reason : undefined;
        report.reviewedBy = req.user._id;
        report.reviewedAt = new Date();
        await report.save();
        return res.json({ report: view(report, null) });
    } catch (err) {
        return serverError(res, 'Review', err);
    }
};
