const express = require('express');
const multer = require('multer');
const authJWT = require('../middlewares/authJWT');
const reportController = require('../controllers/reportController');

const router = express.Router();

// Trois photos au plus, 2 Mo chacune : l'application les compresse avant l'envoi.
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 3, fileSize: 2 * 1024 * 1024, fields: 2, fieldSize: 20 * 1024 } });
const photos = (req, res, next) => upload.array('photos', 3)(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooBig ? 413 : 400).json({
        message: tooBig ? 'Une photo dépasse 2 Mo.' : 'Trois photos au maximum.',
        errors: { photos: tooBig ? 'Une photo dépasse 2 Mo.' : 'Trois photos au maximum.' },
    });
});

// Carte publique : sans connexion.
router.get('/map', reportController.map);
router.get('/map/:id', reportController.mapPoint);

router.post('/', authJWT(), photos, reportController.create);
router.get('/nearby', authJWT(), reportController.nearby);
router.get('/mine', authJWT(), reportController.mine);
router.get('/', authJWT(['manager', 'admin']), reportController.list);
router.get('/:id', authJWT(), reportController.get);
router.post('/:id/confirm', authJWT(), reportController.confirm);
router.patch('/:id/status', authJWT(['manager', 'admin']), reportController.review);

module.exports = router;
