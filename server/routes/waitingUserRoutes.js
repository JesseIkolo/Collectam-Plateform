const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../config/env');
const waitingUserController = require('../controllers/waitingUserController');

const router = express.Router();

// 10 inscriptions par heure et par adresse IP, pour limiter les inscriptions automatisées.
const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.isTest,
    message: { message: 'Trop d’inscriptions depuis cette connexion. Réessayez dans une heure.' },
});

router.post('/', registerLimiter, waitingUserController.register);
router.get('/count', waitingUserController.count);
router.get('/invite/:code', waitingUserController.invite);

module.exports = router;
