const crypto = require('crypto');
const net = require('net');
const rateLimit = require('express-rate-limit');
const config = require('../config/env');
const authService = require('../services/authService');
const { extractToken } = require('./authJWT');
const { normalizeCameroonPhone } = require('../utils/phone');

// Limites de débit de l'API, toutes sur une fenêtre de 15 minutes.
//
//   api          garde-fou général : par compte quand la personne est connectée, sinon par adresse.
//   sendCode     routes qui font partir un code par WhatsApp : par numéro visé, plus un plafond large par adresse.
//   checkSecret  routes où l'on propose un code ou un mot de passe : pareil, seuls les échecs comptent.
//                Ces deux-là s'écrivent avec la cible de la route : sendCode(by.phone), checkSecret(by.login)…
//   upload       routes qui reçoivent des photos : par compte.
//
// Pourquoi ne pas compter seulement par adresse : des centaines d'abonnés mobiles sortent par la même adresse
// (NAT des opérateurs). Une limite basse par adresse bloquerait des personnes qui n'ont rien fait.
// La limite basse porte donc sur le numéro (ou le défi) visé : c'est lui qu'on protège du harcèlement et de
// la force brute. Le plafond par adresse, bien plus haut, arrête seulement un robot qui change de numéro à chaque essai.
// Les compteurs vivent en mémoire : ils repartent de zéro au redémarrage et ne sont pas partagés entre plusieurs instances.
const WINDOW_MS = 15 * 60 * 1000;
const LIMITS = {
    apiByAddress: 1200,
    apiByAccount: 600,
    sendCode: 5,
    sendCodeByAddress: 300,
    checkSecret: 10,
    checkSecretByAddress: 300,
    upload: 40,
};

// En IPv6, une box ou un téléphone reçoit un bloc /64 entier : on compte par bloc,
// sinon il suffirait de changer d'adresse dans son propre bloc pour repartir de zéro.
const clientKey = (ip) => {
    const address = String(ip || '').split('%')[0];
    if (!net.isIPv6(address)) return address || 'inconnue';
    const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) return mapped[1];
    const [head, tail] = address.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
    return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
};

// Compte connecté : celui que authJWT a déjà chargé, sinon celui du jeton de session s'il est valide.
// Les jetons d'étape (inscription, seconde étape) ne sont pas des sessions : verifySessionToken les refuse.
const accounts = new WeakMap();
const accountOf = (req) => {
    if (req.user) return String(req.user._id);
    if (accounts.has(req)) return accounts.get(req);
    let id = null;
    const token = extractToken(req);
    if (token) {
        try {
            id = String(authService.verifySessionToken(token).id);
        } catch {
            // Jeton expiré, falsifié ou d'étape : la requête compte pour son adresse.
        }
    }
    accounts.set(req, id);
    return id;
};

// Un proxy devant l'API sans TRUST_PROXY : tout le monde arrive avec l'adresse du proxy, donc un seul compteur pour tous.
let proxyWarned = false;
const byAddress = (req) => {
    if (!proxyWarned && req.headers['x-forwarded-for'] && req.app.get('trust proxy') === false) {
        proxyWarned = true;
        console.warn('[Débit] En-tête X-Forwarded-For reçu alors que TRUST_PROXY est vide : derrière un proxy, tous les visiteurs partagent un seul compteur. Voir server/.env.example.');
    }
    return `adresse:${clientKey(req.ip)}`;
};
const byAccount = (req) => {
    const id = accountOf(req);
    return id ? `compte:${id}` : byAddress(req);
};

// Ce que vise la requête. Chaque route déclare le champ qu'elle utilise pour trouver le compte, et lui seul compte :
// si le compteur lisait un autre champ, il suffirait d'y mettre une valeur différente à chaque essai pour ne jamais
// atteindre la limite. Sans cible lisible, la validation refuse la requête : seul le plafond par adresse s'applique.
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
// Normalisé, pour que « 6 99… » et « +237 699… » comptent ensemble.
const phoneKey = (phone) => `numéro:${normalizeCameroonPhone(phone) || phone.replace(/\s/g, '')}`;
const by = {
    // Routes qui cherchent le compte par `phone`.
    phone: ({ phone }) => (text(phone) ? phoneKey(text(phone)) : null),
    // Routes qui lisent le compte dans le jeton de défi. Haché : il ne doit pas rester en mémoire en clair.
    challenge: ({ challengeToken }) => (text(challengeToken)
        ? `défi:${crypto.createHash('sha256').update(text(challengeToken)).digest('hex').slice(0, 32)}`
        : null),
    // Anciennes routes : même ordre que findUserByIdentifier (controllers/authController.js).
    login: ({ identifier, username, phone }) => {
        const value = text(identifier) || text(username) || text(phone);
        if (!value) return null;
        // Un numéro compte avec les autres routes ; une adresse e-mail qui contient des chiffres n'en est pas un.
        return /^[\d\s+().-]+$/.test(value) ? phoneKey(value) : `identifiant:${value.toLowerCase()}`;
    },
};

// Réponse 429 : même forme que les autres erreurs de l'API. `retryAfter` est en secondes, comme l'en-tête Retry-After.
const refuse = (message) => (req, res) => {
    const reset = req.rateLimit && req.rateLimit.resetTime;
    const retryAfter = reset ? Math.max(1, Math.ceil((reset.getTime() - Date.now()) / 1000)) : WINDOW_MS / 1000;
    res.status(429).json({ message, reason: 'rate', retryAfter });
};

// Fabrique un jeu de limiteurs. `limits` remplace les valeurs par défaut (les tests en passent de petites).
const create = (limits = {}, { skip = () => false } = {}) => {
    const max = { ...LIMITS, ...limits };
    const limiter = (options) => rateLimit({ windowMs: WINDOW_MS, standardHeaders: true, legacyHeaders: false, skip, ...options });
    // Deux limiteurs par route : le plafond par adresse d'abord, puis la limite par cible, dont les en-têtes RateLimit-*
    // sont ceux que le client reçoit. Les routes d'une même famille partagent les mêmes compteurs.
    const targets = new WeakMap();
    const targeted = (addressOptions, targetOptions) => {
        const address = limiter({ keyGenerator: byAddress, ...addressOptions });
        const target = limiter({ keyGenerator: (req) => targets.get(req), skip: (req) => skip(req) || !targets.get(req), ...targetOptions });
        return (targetOf) => {
            // Oublier la cible ferait sauter la limite sans bruit : le serveur refuse de démarrer.
            if (typeof targetOf !== 'function') throw new TypeError('Limite de débit : indiquez ce que la route vise (by.phone, by.login ou by.challenge).');
            const aim = (req, res, next) => {
                targets.set(req, targetOf(req.body || {}));
                next();
            };
            return [aim, address, target];
        };
    };
    return {
        api: limiter({
            limit: (req) => (accountOf(req) ? max.apiByAccount : max.apiByAddress),
            keyGenerator: byAccount,
            handler: refuse('Trop de requêtes. Patientez quelques minutes, puis réessayez.'),
        }),
        sendCode: targeted(
            { limit: max.sendCodeByAddress, handler: refuse('Trop de codes demandés depuis cette connexion. Réessayez dans quelques minutes.') },
            { limit: max.sendCode, handler: refuse('Trop de codes demandés pour ce numéro. Réessayez dans quelques minutes.') },
        ),
        checkSecret: targeted(
            { limit: max.checkSecretByAddress, skipSuccessfulRequests: true, handler: refuse('Trop d’essais depuis cette connexion. Réessayez dans quelques minutes.') },
            { limit: max.checkSecret, skipSuccessfulRequests: true, handler: refuse('Trop d’essais pour ce compte. Réessayez dans quelques minutes.') },
        ),
        upload: limiter({
            limit: max.upload,
            keyGenerator: byAccount,
            handler: refuse('Trop de photos envoyées. Patientez quelques minutes, puis réessayez.'),
        }),
    };
};

// Les tests enchaînent des centaines de requêtes depuis une seule adresse : les limites y sont coupées.
// Le test du limiteur les rallume avec setEnabled(true).
let enabled = !config.isTest;

module.exports = {
    ...create({}, { skip: () => !enabled }),
    WINDOW_MS,
    LIMITS,
    clientKey,
    by,
    create,
    setEnabled(value) { enabled = Boolean(value); },
};
