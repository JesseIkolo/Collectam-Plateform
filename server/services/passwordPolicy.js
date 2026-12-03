const bcrypt = require('bcryptjs');

const MIN_LENGTH = 12;
const HISTORY_SIZE = 3;

// Règles de l'écran « Nouveau mot de passe » : 12 caractères, une lettre et un chiffre,
// différent des trois derniers. Renvoie la liste des règles non respectées.
exports.MIN_LENGTH = MIN_LENGTH;

exports.check = (password) => {
    const failed = [];
    if (typeof password !== 'string' || password.length < MIN_LENGTH) failed.push('length');
    if (!/\p{L}/u.test(password || '') || !/\d/.test(password || '')) failed.push('mix');
    return failed;
};

// Vrai si le mot de passe est l'actuel ou l'un des précédents conservés.
exports.isReused = async (user, password) => {
    const hashes = [user.password, ...(user.passwordHistory || [])].filter(Boolean);
    for (const hash of hashes) {
        if (await bcrypt.compare(password, hash)) return true;
    }
    return false;
};

// Range l'empreinte actuelle dans l'historique avant de changer le mot de passe.
exports.remember = (user) => {
    if (!user.password) return;
    user.passwordHistory = [user.password, ...(user.passwordHistory || [])].slice(0, HISTORY_SIZE - 1);
};
