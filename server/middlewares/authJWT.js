const User = require('../models/User');
const authService = require('../services/authService');

// Le jeton vient du cookie httpOnly `token` (navigateur) ou, à défaut,
// de l'en-tête `Authorization: Bearer <jeton>` (clients API, tests).
const extractToken = (req) => {
    if (req.cookies && req.cookies.token) return req.cookies.token;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) return authHeader.slice(7).trim();
    return null;
};

module.exports = (roles = []) => {
    // roles: string ou tableau de rôles autorisés
    if (typeof roles === 'string') roles = [roles];
    return async (req, res, next) => {
        const token = extractToken(req);
        if (!token) {
            return res.status(401).json({ message: 'Token manquant' });
        }
        let decoded;
        try {
            // Refuse aussi les jetons d'étape (seconde étape, inscription) : ce ne sont pas des sessions.
            decoded = authService.verifySessionToken(token);
        } catch (err) {
            return res.status(401).json({ message: 'Token invalide ou expiré' });
        }
        try {
            req.user = await User.findById(decoded.id).select('-password');
        } catch (err) {
            return next(err);
        }
        if (!req.user) return res.status(401).json({ message: 'Utilisateur non trouvé' });
        if (roles.length && !roles.includes(req.user.role)) {
            return res.status(403).json({ message: 'Accès interdit' });
        }
        next();
    };
};

// Le limiteur de débit lit le même jeton pour compter par compte.
module.exports.extractToken = extractToken;
