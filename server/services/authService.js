const jwt = require('jsonwebtoken');
const config = require('../config/env');

// Jetons JWT uniquement. Les OTP sont gérés par otpService.
module.exports = {
    generateToken: (user) => {
        return jwt.sign({ id: user._id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
    },

    verifyToken: (token) => {
        return jwt.verify(token, config.jwtSecret);
    },

    // Jeton de session : il désigne un compte et rien d'autre.
    // Les jetons d'étape (seconde étape de la connexion web, inscription par téléphone)
    // sont signés avec le même secret et portent un champ `purpose`. Les accepter ici
    // ouvrirait les routes protégées avant la fin de la connexion : tout nouveau jeton
    // d'étape doit donc porter `purpose`.
    verifySessionToken: (token) => {
        const payload = jwt.verify(token, config.jwtSecret);
        if (!payload || typeof payload !== 'object' || !payload.id || payload.purpose) {
            throw new Error('Ce jeton n’est pas un jeton de session');
        }
        return payload;
    },
};
