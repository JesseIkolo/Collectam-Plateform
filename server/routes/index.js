const express = require('express');
const router = express.Router();

// Auth routes
router.use('/auth', require('./authRoutes'));
// Missions
router.use('/missions', require('./missionRoutes'));
// Vehicles
router.use('/vehicles', require('./vehicleRoutes'));
// WastePoints
router.use('/wastepoints', require('./wastePointRoutes'));
// Cartographie
router.use('/maps', require('./mapRoutes'));
// Matching intelligent
router.use('/matching', require('./matchingRoutes'));
// Waiting list
router.use('/waiting-list', require('./waitingUserRoutes'));

// Signalements Instawaste
router.use('/reports', require('./reportRoutes'));
// Dossiers collecteur (pièces, véhicule, Mobile Money) et leur vérification
router.use('/dossiers', require('./dossierRoutes'));
// Pont WhatsApp (file des messages à envoyer, lue par l'extension du staff)
router.use('/bridge', require('./bridgeRoutes'));

// TODO: Ajouter d'autres routes (collecte, missions, véhicules, etc.)

module.exports = router; 