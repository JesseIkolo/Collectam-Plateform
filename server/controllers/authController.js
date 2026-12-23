const User = require('../models/User');
const authService = require('../services/authService');
const otpService = require('../services/otpService');
const config = require('../config/env');
const sessionService = require('../services/sessionService');

const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
};

// Changer cet ordre ? Changer aussi by.login (middlewares/rateLimits.js), sinon la limite d'essais se contourne.
const findUserByIdentifier = ({ identifier, username, phone }) => {
    if (identifier) {
        return User.findOne({
            $or: [
                { email: identifier.toLowerCase() },
                { phone: identifier },
                { username: identifier },
            ],
        });
    }
    if (username) return User.findOne({ username });
    if (phone) return User.findOne({ phone });
    return null;
};

const publicUser = (user) => ({
    id: user._id,
    name: user.name,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    username: user.username,
    phone: user.phone,
    role: user.role,
    type: user.type,
    profile: user.profile,
    // Seuls les collecteurs dont le dossier est validé reçoivent des missions.
    collectorVerified: user.role === 'collector' ? Boolean(user.collectorVerifiedAt) : undefined,
    quartier: user.quartier,
    landmark: user.landmark,
    lang: user.lang,
});

const serverError = (res, scope, err) => {
    console.error(`[Auth][${scope}]`, err);
    res.status(500).json({ message: 'Erreur serveur' });
};

exports.register = async (req, res) => {
    try {
        const { name, email, password, phone, username, firstName, lastName, nickname, type } = req.body;
        // Vérifier unicité email, username, phone
        if (email) {
            const existingEmail = await User.findOne({ email: email.toLowerCase() });
            if (existingEmail) {
                return res.status(409).json({
                    message: "Votre adresse email est déjà utilisée. Veuillez réessayer avec une autre adresse, vous connecter ou récupérer votre mot de passe."
                });
            }
        }
        if (username) {
            const existingUsername = await User.findOne({ username });
            if (existingUsername) {
                return res.status(409).json({
                    message: "Ce nom d'utilisateur est déjà utilisé. Veuillez en choisir un autre ou vous connecter."
                });
            }
        }
        const existingPhone = await User.findOne({ phone });
        if (existingPhone) {
            return res.status(409).json({
                message: "Ce numéro de téléphone est déjà utilisé. Veuillez en saisir un autre ou vous connecter."
            });
        }
        const user = new User({ name, email, password, phone, username, firstName, lastName, nickname, type });
        await user.save();
        await otpService.generateOTP(user); // Envoi OTP
        res.status(201).json({ message: 'Inscription réussie. Vérifiez votre téléphone pour l’OTP.' });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(409).json({ message: 'Un compte existe déjà avec ces informations.' });
        }
        if (err && err.name === 'ValidationError') {
            return res.status(400).json({ message: err.message });
        }
        serverError(res, 'Register', err);
    }
};

exports.login = async (req, res) => {
    try {
        const { password } = req.body;
        const query = findUserByIdentifier(req.body);
        const user = query ? await query.select('+password') : null;
        if (!user || !user.password || !(await user.comparePassword(password))) {
            return res.status(401).json({ message: 'Identifiant ou mot de passe invalide' });
        }
        if (user.otp && user.otp.code) {
            return res.status(403).json({ message: 'Vérification OTP requise' });
        }
        const token = authService.generateToken(user);
        res.cookie('token', token, { ...COOKIE_OPTIONS, maxAge: 7 * 24 * 60 * 60 * 1000 }); // 7 jours
        res.json({ user: publicUser(user) });
    } catch (err) {
        serverError(res, 'Login', err);
    }
};

exports.logout = async (req, res) => {
    try {
        // Révoque aussi le jeton de rafraîchissement, s'il y en a un.
        await sessionService.close(req, res);
        res.json({ message: 'Déconnecté' });
    } catch (err) {
        serverError(res, 'Logout', err);
    }
};

exports.me = (req, res) => {
    res.json({ user: publicUser(req.user) });
};

// Vérification de l'OTP envoyé à l'inscription
exports.verifyOTP = async (req, res) => {
    try {
        const { otp } = req.body;
        const user = await findUserByIdentifier(req.body);
        // Même réponse que l'utilisateur existe ou non (pas d'énumération des comptes)
        const valid = await otpService.validateOTP(user, otp);
        if (!valid) return res.status(400).json({ message: 'OTP invalide ou expiré' });
        res.json({ message: 'OTP validé. Vous pouvez vous connecter.' });
    } catch (err) {
        serverError(res, 'VerifyOTP', err);
    }
};

// --- Réinitialisation du mot de passe ---
exports.requestPasswordReset = async (req, res) => {
    try {
        const user = await findUserByIdentifier(req.body);
        if (user) await otpService.generateOTP(user);
        // Réponse identique que le compte existe ou non (pas d'énumération des comptes)
        res.json({ message: 'Si un compte correspond, un code OTP vient d’être envoyé.' });
    } catch (err) {
        serverError(res, 'PasswordReset', err);
    }
};

exports.verifyResetOtp = async (req, res) => {
    try {
        const user = await findUserByIdentifier(req.body);
        if (!otpService.isValid(user, req.body.otp)) {
            return res.status(400).json({ message: 'OTP invalide ou expiré' });
        }
        res.json({ message: 'OTP validé. Vous pouvez réinitialiser votre mot de passe.' });
    } catch (err) {
        serverError(res, 'VerifyResetOtp', err);
    }
};

exports.updatePassword = async (req, res) => {
    try {
        const { password, otp } = req.body;
        const user = await findUserByIdentifier(req.body);
        if (!otpService.isValid(user, otp)) {
            return res.status(400).json({ message: 'OTP invalide ou expiré' });
        }
        user.password = password;
        user.otp = undefined;
        await user.save();
        res.json({ message: 'Mot de passe mis à jour avec succès' });
    } catch (err) {
        serverError(res, 'UpdatePassword', err);
    }
};
