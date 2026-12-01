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
};
