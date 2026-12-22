const express = require('express');
const multer = require('multer');
const authJWT = require('../middlewares/authJWT');
const rateLimits = require('../middlewares/rateLimits');
const reportController = require('../controllers/reportController');

const router = express.Router();

// Trois photos au plus, 2 Mo chacune : l'application les compresse avant l'envoi.
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 3, fileSize: 2 * 1024 * 1024, fields: 2, fieldSize: 20 * 1024 } });
const receive = (handler, tooMany) => (req, res, next) => handler(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    const message = tooBig ? 'Une photo dépasse 2 Mo.' : tooMany;
    return res.status(tooBig ? 413 : 400).json({ message, errors: { photos: message } });
});
// La limite d'envois passe avant la lecture des fichiers : une requête refusée ne charge rien en mémoire.
const photos = [rateLimits.upload, receive(upload.array('photos', 3), 'Trois photos au maximum.')];
// Preuve de nettoyage : une seule photo.
const proofPhoto = [rateLimits.upload, receive(upload.single('photo'), 'Une seule photo.')];
const collector = [authJWT('collector'), reportController.verifiedCollector];
const staff = authJWT(['manager', 'admin']);

// Carte publique : sans connexion.
router.get('/map', reportController.map);
router.get('/map/:id', reportController.mapPoint);

router.post('/', authJWT(), photos, reportController.create);
router.get('/nearby', authJWT(), reportController.nearby);
router.get('/mine', authJWT(), reportController.mine);
// Missions Instawaste : avant « /:id ».
router.get('/missions', collector, reportController.missions);
router.get('/', staff, reportController.list);
router.get('/:id', authJWT(), reportController.get);
router.post('/:id/confirm', authJWT(), reportController.confirm);
router.post('/:id/feedback', authJWT(), reportController.feedback);
router.post('/:id/accept', collector, reportController.accept);
router.post('/:id/decline', collector, reportController.decline);
router.post('/:id/release', collector, reportController.release);
router.post('/:id/proof', collector, proofPhoto, reportController.sendProof);
router.patch('/:id/status', staff, reportController.review);
router.patch('/:id/proof', staff, reportController.reviewProof);

module.exports = router;
