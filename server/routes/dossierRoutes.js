const express = require('express');
const multer = require('multer');
const authJWT = require('../middlewares/authJWT');
const rateLimits = require('../middlewares/rateLimits');
const dossierController = require('../controllers/dossierController');

const router = express.Router();

// Une photo à la fois, 2 Mo au plus : l'application la réduit avant l'envoi.
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 2 * 1024 * 1024, fields: 0 } });
const receive = (req, res, next) => upload.single('photo')(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    const message = tooBig ? 'La photo dépasse 2 Mo.' : 'Une seule photo.';
    return res.status(tooBig ? 413 : 400).json({ message, reason: tooBig ? 'tooBig' : 'photo' });
});
// La limite d'envois passe avant la lecture du fichier : une requête refusée ne charge rien en mémoire.
const photo = [rateLimits.upload, receive];
const collector = authJWT('collector');
const staff = authJWT(['manager', 'admin']);

// Le collecteur et son propre dossier : avant « /:id ».
router.get('/mine', collector, dossierController.mine);
router.patch('/mine', collector, dossierController.update);
router.post('/mine/submit', collector, dossierController.submit);
router.post('/mine/documents/:kind', collector, photo, dossierController.upload);
router.get('/mine/documents/:kind', collector, dossierController.ownDocument);

// L'équipe : file des dossiers envoyés, photos et décision.
router.get('/', staff, dossierController.list);
router.get('/:id/documents/:kind', staff, dossierController.document);
router.patch('/:id', staff, dossierController.review);

module.exports = router;
