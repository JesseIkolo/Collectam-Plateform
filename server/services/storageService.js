const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const config = require('../config/env');

// Stockage des fichiers envoyés par les usagers. Un seul pilote aujourd'hui : le disque local.
// Le pilote Cloudflare R2 (compatible S3) aura la même interface : save, remove, url.

// Types acceptés, reconnus à leurs premiers octets et non au nom du fichier.
const SIGNATURES = [
    { ext: 'jpg', mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { ext: 'png', mime: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
    { ext: 'webp', mime: 'image/webp', test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
];

const detectImage = (buffer) => (buffer && buffer.length >= 12 ? SIGNATURES.find((s) => s.test(buffer)) || null : null);

const disk = {
    async save(folder, buffer, ext) {
        const key = `${folder}/${crypto.randomBytes(16).toString('hex')}.${ext}`;
        const target = path.join(config.uploadDir, key);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, buffer, { flag: 'wx' });
        return key;
    },
    async remove(key) {
        // La clé vient de la base, mais on refuse quand même tout chemin qui sortirait du dossier.
        const target = path.resolve(config.uploadDir, key);
        if (!target.startsWith(path.resolve(config.uploadDir) + path.sep)) return;
        await fs.rm(target, { force: true });
    },
    url: (key) => `/uploads/${key}`,
};

const drivers = { disk };

const driver = () => {
    const d = drivers[config.storageDriver];
    if (!d) throw new Error(`Pilote de stockage inconnu : ${config.storageDriver}`);
    return d;
};

module.exports = {
    detectImage,
    // Enregistre une image et renvoie sa clé. Lève une erreur si ce n'est pas une image acceptée.
    async saveImage(folder, buffer) {
        const kind = detectImage(buffer);
        if (!kind) throw Object.assign(new Error('Type de fichier refusé'), { code: 'UNSUPPORTED_IMAGE' });
        return driver().save(folder, buffer, kind.ext);
    },
    remove: (key) => driver().remove(key),
    url: (key) => driver().url(key),
};
