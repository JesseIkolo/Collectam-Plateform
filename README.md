# Collectam

Plateforme de collecte de déchets. Pilote : Douala (Cameroun), paiement par Mobile Money.

## Contenu du dépôt

| Dossier | Rôle | État |
|---|---|---|
| `server/` | API REST : Node.js 20, Express 5, MongoDB (Mongoose 8) | Démarre, authentification testée |
| `cosmos-verse/` | Site public (landing, waitlist) : Vite, React, TypeScript, Tailwind | Se compile, pas encore relié à l'API |
| `webapp/` | Ancien back-office (Create React App, IBM Carbon) | Référence fonctionnelle, sera abandonné |
| `collectamadmin/` | Vide | Sera supprimé |

## Prérequis

- Node.js 20 et npm 10
- MongoDB 6 ou plus, en local (`mongod`) ou sur MongoDB Atlas

## Démarrer l'API

```bash
cd server
npm install
cp .env.example .env
```

Renseignez ensuite `server/.env`, en particulier `JWT_SECRET` : l'API refuse de démarrer sans lui. Pour en générer un :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Puis lancez l'API :

```bash
npm run dev
```

`npm run dev` relance le serveur à chaque modification ; `npm start` le lance sans surveillance. L'API écoute sur `http://localhost:5000` ; `GET /api/health` répond `{"status":"ok"}`.

> Sur macOS, le port 5000 peut être occupé par le récepteur AirPlay. Dans ce cas, changez `PORT` dans `server/.env`.

### Variables d'environnement de l'API (`server/.env`)

| Variable | Obligatoire | Valeur par défaut | Rôle |
|---|---|---|---|
| `JWT_SECRET` | Oui | aucune | Secret de signature des jetons, 32 caractères au minimum. |
| `MONGO_URI` | Non | `mongodb://localhost:27017/collectam` | Chaîne de connexion MongoDB. |
| `PORT` | Non | `5000` | Port d'écoute. |
| `CORS_ORIGIN` | Non | aucune | Origines autorisées à appeler l'API depuis un navigateur, séparées par des virgules. |
| `NODE_ENV` | Non | `development` | `production` active les cookies `Secure` et masque les OTP dans les logs. |

### Authentification

| Route | Rôle |
|---|---|
| `POST /api/auth/register` | Inscription. Un OTP à 6 chiffres est généré. |
| `POST /api/auth/verify-otp` | Validation de l'OTP : `{ otp, identifier }`. |
| `POST /api/auth/login` | Connexion : `{ identifier, password }`. Pose le cookie httpOnly `token`. |
| `GET /api/auth/me` | Utilisateur connecté. |
| `POST /api/auth/logout` | Supprime le cookie. |
| `POST /api/auth/request-password-reset`, `verify-reset-otp`, `update-password` | Réinitialisation du mot de passe par OTP. |

Les routes protégées lisent le jeton dans le cookie `token` ou, à défaut, dans l'en-tête `Authorization: Bearer <jeton>`.

L'envoi des OTP par SMS ou WhatsApp n'est pas encore branché : hors production, le code s'affiche dans la console du serveur.

### Tests

```bash
cd server
npm test
```

Les tests utilisent une base MongoDB en mémoire : aucun `mongod` n'est nécessaire. Le premier lancement télécharge le binaire MongoDB.

## Démarrer le site public

```bash
cd cosmos-verse
npm install
cp .env.example .env
npm run dev
```

Le site s'ouvre sur `http://localhost:3000`. Autres commandes : `npm run build`, `npm run typecheck`, `npm test`.

| Variable (`cosmos-verse/.env`) | Rôle |
|---|---|
| `VITE_PUBLIC_BUILDER_KEY` | Clé publique Builder.io. |
| `PING_MESSAGE` | Message de la route de démonstration. |

## Secrets

Aucun fichier `.env` ne doit être committé : ils sont ignorés par git, seuls les `.env.example` (sans valeurs) sont suivis.

## Intégration continue

`.github/workflows/ci.yml` s'exécute sur chaque pull request et sur les branches `main` et `development` : installation, lint s'il existe, tests de l'API ; vérification des types, tests et compilation du site.
