const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const config = require('../config/env');

// Stockage des fichiers envoyés par les usagers. Un seul pilote aujourd'hui : le disque local.
// Le pilote Cloudflare R2 (compatible S3) aura la même interface : save, read, remove, url.
// Deux espaces : le public (photos de signalement, servies sous /uploads) et le privé
// (pièces du dossier collecteur), qui n'est jamais servi en statique.

// Types acceptés, reconnus à leurs premiers octets et non au nom du fichier.
const SIGNATURES = [
    { ext: 'jpg', mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { ext: 'png', mime: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
    { ext: 'webp', mime: 'image/webp', test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
];

const detectImage = (buffer) => (buffer && buffer.length >= 12 ? SIGNATURES.find((s) => s.test(buffer)) || null : null);

const diskAt = (root) => {
    // La clé vient de la base, mais on refuse quand même tout chemin qui sortirait du dossier.
    const inside = (key) => {
        const target = path.resolve(root(), String(key));
        return target.startsWith(path.resolve(root()) + path.sep) ? target : null;
    };
    return {
        async save(folder, buffer, ext) {
            const key = `${folder}/${crypto.randomBytes(16).toString('hex')}.${ext}`;
            const target = path.join(root(), key);
            await fs.mkdir(path.dirname(target), { recursive: true });
            await fs.writeFile(target, buffer, { flag: 'wx' });
            return key;
        },
        // Renvoie null si le fichier n'existe pas (ou plus).
        async read(key) {
            const target = inside(key);
            if (!target) return null;
            try {
                return await fs.readFile(target);
            } catch (err) {
                if (err.code === 'ENOENT') return null;
                throw err;
            }
        },
        async remove(key) {
            const target = inside(key);
            if (target) await fs.rm(target, { force: true });
        },
    };
};

const drivers = {
    disk: {
        public: { ...diskAt(() => config.uploadDir), url: (key) => `/uploads/${key}` },
        private: diskAt(() => config.privateDir),
    },
};

const driver = () => {
    const d = drivers[config.storageDriver];
    if (!d) throw new Error(`Pilote de stockage inconnu : ${config.storageDriver}`);
    return d;
};

const checked = (buffer) => {
    const kind = detectImage(buffer);
    if (!kind) throw Object.assign(new Error('Type de fichier refusé'), { code: 'UNSUPPORTED_IMAGE' });
    return kind;
};

module.exports = {
    detectImage,
    // Enregistre une image et renvoie sa clé. Lève une erreur si ce n'est pas une image acceptée.
    saveImage: async (folder, buffer) => driver().public.save(folder, buffer, checked(buffer).ext),
    remove: (key) => driver().public.remove(key),
    url: (key) => driver().public.url(key),
    // Espace privé : même contrôle du type, mais aucune adresse publique. `readPrivate` renvoie
    // le contenu et son type, ou null si le fichier manque.
    savePrivateImage: async (folder, buffer) => driver().private.save(folder, buffer, checked(buffer).ext),
    async readPrivate(key) {
        const buffer = await driver().private.read(key);
        const kind = detectImage(buffer);
        return kind ? { buffer, mime: kind.mime } : null;
    },
    removePrivate: (key) => driver().private.remove(key),
};
