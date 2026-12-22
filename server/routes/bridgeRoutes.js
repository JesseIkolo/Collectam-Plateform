const express = require('express');
const bridgeAuth = require('../middlewares/bridgeAuth');
const bridgeController = require('../controllers/bridgeController');

const router = express.Router();

router.use(bridgeAuth);
router.get('/outbox', bridgeController.list);
router.post('/outbox/:id/sent', bridgeController.markSent);

module.exports = router;
