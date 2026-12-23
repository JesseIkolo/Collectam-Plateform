# Collectam

Plateforme de collecte de déchets. Pilote : Douala (Cameroun), paiement par Mobile Money.

## Contenu du dépôt

| Dossier | Rôle | État |
|---|---|---|
| `server/` | API REST : Node.js 20, Express 5, MongoDB (Mongoose 8) | Démarre, authentification testée |
| `apps/site/` | Site public : landing, waitlist, page d'invitation, carte Instawaste. Vite, React, TypeScript, Tailwind | Relié à l'API de waitlist et à la carte publique |
| `apps/app/` | Application mobile (usager et collecteur) : inscription et connexion par code WhatsApp, carte d'accueil des dépôts, signalement, dossier et missions du collecteur | Flows 1 et 3 faits, le reste arrive par sprint |
| `apps/console/` | Console web : back-office et espaces professionnels, menu à gauche | Connexion en deux étapes, modération des signalements et vérification des dossiers collecteur faites |
| `packages/map/` | Carte Leaflet partagée, fonds de carte configurables. `@collectam/map/reports` : familles et couleurs des repères, sans Leaflet | Utilisée par le site, l'application et la console |
| `packages/geo/` | Géolocalisation et quartiers de Douala, partagés par le site et l'application | Testé |
| `packages/tokens/` | Jetons de design exportés de Figma : variables CSS et préréglage Tailwind | Généré, vérifié en CI |
| `packages/ui/` | Composants React alignés sur les composants Figma | 24 composants, testés |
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
| `PRIVATE_DIR` | Non | `server/private` | Dossier des pièces des dossiers collecteur. Jamais servi en accès libre. |
| `TRUST_PROXY` | Non | aucune | Derrière un proxy inverse : nombre de proxys traversés (`1` dans le cas courant) ou leurs adresses. Voir « Limites de débit ». |

### Authentification

| Route | Rôle |
|---|---|
| `POST /api/auth/register` | Inscription. Un OTP à 6 chiffres est généré. |
| `POST /api/auth/verify-otp` | Validation de l'OTP : `{ otp, identifier }`. |
| `POST /api/auth/login` | Connexion : `{ identifier, password }`. Pose le cookie httpOnly `token`. |
| `GET /api/auth/me` | Utilisateur connecté. |
| `POST /api/auth/logout` | Supprime le cookie. |
| `POST /api/auth/request-password-reset`, `verify-reset-otp`, `update-password` | Réinitialisation du mot de passe par OTP. |

Les routes protégées lisent le jeton dans le cookie `token` ou, à défaut, dans l'en-tête `Authorization: Bearer <jeton>`. Seul un jeton de session y est accepté : les jetons d'étape (seconde étape de la connexion web, inscription par téléphone) sont refusés.

L'envoi des OTP par SMS ou WhatsApp n'est pas encore branché : hors production, le code s'affiche dans la console du serveur.

### Limites de débit

Toutes les limites portent sur 15 minutes. Elles sont définies dans `server/middlewares/rateLimits.js`.

| Limite | Seuil | Compté par | Routes |
|---|---|---|---|
| Garde-fou général | 600 requêtes par compte connecté, 1 200 par adresse sans connexion | compte, sinon adresse | toute l'API |
| Envoi de code | 5 demandes par numéro (ou par défi pour `/web/resend`), et 300 par adresse | numéro, plus plafond par adresse | `/api/auth/phone/request`, `/web/resend`, `/web/password/request`, `/register`, `/request-password-reset` |
| Code ou mot de passe | 10 essais ratés par numéro, identifiant ou défi, et 300 par adresse (les réussites ne comptent pas) | numéro, plus plafond par adresse | `/api/auth/phone/verify`, `/web/login`, `/web/verify`, `/web/password/reset`, `/login`, `/verify-otp`, `/verify-reset-otp`, `/update-password` |
| Envoi de photos | 40 envois | compte | `POST /api/reports`, `POST /api/reports/:id/proof`, `POST /api/dossiers/mine/documents/:kind` |
| Inscription à la waitlist | 10 par heure | adresse | `POST /api/waiting-list` |

- Envoi de code et essais comptent surtout par numéro visé : derrière un NAT d'opérateur, un abonné qui abuse ne bloque pas ses voisins. Le plafond par adresse, bien plus haut, arrête un robot qui change de numéro à chaque essai. Revers : quelqu'un peut épuiser les 10 essais d'un numéro et en bloquer la connexion pendant 15 minutes.
- Chaque route déclare le champ qu'elle utilise pour trouver le compte : `sendCode(by.phone)`, `checkSecret(by.challenge)`, `checkSecret(by.login)`. Seul ce champ sert de clé, sinon un champ inutile, changé à chaque essai, suffirait à contourner la limite. Sans cible déclarée, le serveur refuse de démarrer.
- Les anciennes routes (`/login`, `/verify-otp`…) acceptent l'e-mail, le nom d'utilisateur ou le numéro : chacun a son compteur, soit 30 essais au plus pour un même compte.
- Le garde-fou compte par compte parce que beaucoup d'abonnés mobiles sortent par la même adresse (NAT des opérateurs) : une limite basse par adresse bloquerait des personnes qui n'ont rien fait.
- Les limites par numéro restent en place en plus : 3 codes par heure et 3 essais par code (connexion par téléphone), blocage après 5 mots de passe faux (connexion web).
- Une requête refusée reçoit un `429` avec `{ message, reason: "rate", retryAfter }` et l'en-tête `Retry-After`, en secondes. Les refus apparaissent dans `server/logs/access.log` : c'est là qu'on voit si un seuil est trop bas.
- En IPv6, le compteur porte sur le bloc `/64`, pas sur l'adresse seule.
- Les fichiers de `/uploads` ne sont pas comptés.
- Les compteurs vivent en mémoire : ils repartent de zéro au redémarrage et ne sont pas partagés entre plusieurs instances de l'API.

**Derrière un proxy inverse**, renseignez `TRUST_PROXY` (voir `server/.env.example`). Sans cela, Express ne voit que l'adresse du proxy : tous les visiteurs partagent un seul compteur, et l'API l'écrit une fois dans ses logs (`[Débit] En-tête X-Forwarded-For reçu…`).

### Tests

```bash
cd server
npm test
```

Les tests utilisent une base MongoDB en mémoire : aucun `mongod` n'est nécessaire. Le premier lancement télécharge le binaire MongoDB.

## Démarrer le front

Le front est organisé en espaces de travail npm (`packages/*`, `apps/*`). Une seule installation, à la racine du dépôt :

```bash
npm install
```

```bash
npm run dev
```

Le site s'ouvre sur `http://localhost:3000`. En développement, `/api` est relayé vers l'API locale (`http://localhost:5000`) ; si elle écoute ailleurs, lancez `API_PROXY_TARGET=http://localhost:5050 npm run dev`.

L'application mobile se lance à part, sur `http://localhost:3100` :

```bash
npm run dev:app
```

Sans `BRIDGE_TOKEN`, le code de vérification s'affiche dans la console de l'API.

La console web se lance sur `http://localhost:3200` :

```bash
npm run dev:console
```

Pour créer un compte professionnel (le mot de passe est demandé au clavier, sans s'afficher) :

```bash
node server/scripts/createProAccount.js --phone "6 99 12 34 56" --name "Nom Prénom" --role admin
```

Un collecteur ne reçoit des missions qu'une fois son dossier validé par l'équipe, dans la rubrique « Dossiers collecteur » de la console (voir plus bas). Pour un essai en local, ce script ouvre les missions sans passer par le dossier :

```bash
node server/scripts/verifyCollector.js --phone "6 99 12 34 56"
```

Ajouter `--revoke` pour les refermer.

Autres commandes, à la racine : `npm run typecheck`, `npm test`, `npm run build`.

| Variable (`apps/site/.env`) | Rôle |
|---|---|
| `VITE_API_URL` | Adresse de l'API en production. Vide en développement. |
| `API_PROXY_TARGET` | Cible du relais `/api` en développement. |

### Jetons de design

`packages/tokens/src/tokens.json` reprend les variables Figma (couleurs, espacements, rayons, durées, typographie). Après une modification, régénérez le CSS :

```bash
npm run build -w @collectam/tokens
```

Dans le code, on n'écrit ni couleur ni dimension en dur : `bg-surface`, `text-secondary`, `p-16`, `gap-8`, `rounded-lg`, `text-heading-h2`.

### Waitlist

| Route | Rôle |
|---|---|
| `POST /api/waiting-list` | Inscription : nom, numéro WhatsApp (+237), quartier, profil, e-mail facultatif, code de parrainage facultatif. Renvoie le prénom, la position dans le quartier et le code de parrainage. |
| `GET /api/waiting-list/count` | Nombre d'inscrits. |
| `GET /api/waiting-list/invite/:code` | Prénom du parrain, pour la page d'invitation `/i/:code`. |

Si une base existante contient déjà la collection `waitingusers`, lancez `WaitingUser.syncIndexes()` une fois : l'index d'unicité de l'e-mail a changé (l'e-mail est devenu facultatif).

### Connexion par téléphone

Inscription et connexion mobile sans mot de passe (flow 1, écrans A3 à A6, B1 et B2).

| Route | Rôle |
|---|---|
| `POST /api/auth/phone/request` | Envoie un code à 6 chiffres par WhatsApp. 45 s entre deux envois, 3 codes par heure et par numéro. |
| `POST /api/auth/phone/verify` | Vérifie le code (3 essais, valable 10 min). Compte existant : session ouverte. Sinon : jeton d'inscription. |
| `POST /api/auth/phone/register` | Crée le compte avec le jeton d'inscription (nom, profil, quartier, repère, position facultative). |
| `POST /api/auth/refresh` | Renouvelle la session. Le jeton de rafraîchissement est remplacé à chaque appel. |
| `POST /api/auth/logout` | Ferme la session. |

La session tient dans deux cookies `httpOnly` : `token` (accès, 15 minutes) et `refresh` (30 jours, envoyé seulement à `/api/auth`). Si un ancien jeton de rafraîchissement est rejoué, toute la connexion est fermée.

Si une base existante contient déjà des comptes, lancez `User.syncIndexes()` une fois : le téléphone devient unique et l'e-mail facultatif.

### Connexion web des espaces professionnels

Numéro et mot de passe, puis code par WhatsApp (flow 1, écrans C1, C2, C4 et C5).

| Route | Rôle |
|---|---|
| `POST /api/auth/web/login` | Vérifie le mot de passe. Appareil de confiance : session ouverte. Sinon : code envoyé. Verrou de 15 min après 5 échecs. |
| `POST /api/auth/web/verify` | Vérifie le code et ouvre la session. `trustDevice` dispense du code pendant 30 jours sur cet appareil. |
| `POST /api/auth/web/resend` | Renvoie le code de la seconde étape. |
| `POST /api/auth/web/password/request` | Mot de passe oublié : envoie un code si le compte existe, même réponse sinon. |
| `POST /api/auth/web/password/reset` | Nouveau mot de passe (12 caractères, une lettre et un chiffre, différent des 3 derniers). Ferme les autres sessions. |

### Signalements Instawaste

Signalement d'un dépôt sauvage avec position et photos (flow 3, écrans S1 à S7), carte d'accueil de l'application (`/accueil`, écran S0), missions de nettoyage des collecteurs (`/missions`, écrans S9 et S10), avant et après pour l'auteur (`/signalements/:id`, écran S8), carte publique sur le site (`/instawaste`, écrans W1 à W3) et modération dans la console (`/signalements`, écran BO1).

Sur la carte d'accueil, chaque personne voit les dépôts vérifiés par l'équipe et ses propres signalements encore en vérification. Elle peut confirmer avoir vu un dépôt signalé par quelqu'un d'autre.

| Route | Rôle |
|---|---|
| `POST /api/reports` | Crée un signalement : 1 à 3 photos (JPEG, PNG ou WebP, 2 Mo chacune), position, types, volume. 10 par jour et par personne. |
| `GET /api/reports/nearby` | Dépôts déjà signalés à moins de 50 m, pour éviter les doublons. L'équipe peut élargir jusqu'à 200 m (`radius`) pour retrouver l'original d'un doublon. |
| `POST /api/reports/:id/confirm` | « C'est le même dépôt » ou « Je l'ai vu aussi » : une confirmation par personne. `already` vaut `true` si elle était déjà donnée. |
| `GET /api/reports/mine` | Mes signalements et leur suivi. |
| `GET /api/reports/:id` | Un signalement. L'auteur et l'équipe lisent la fiche complète ; les autres comptes ne lisent que la fiche publique, et seulement après vérification. |
| `GET /api/reports/map` | Carte publique, sans connexion : seulement les signalements vérifiés, sans photo ni auteur, avec les chiffres (signalés, nettoyés, quartiers). |
| `GET /api/reports/map/:id` | Fiche publique d'un point : types, volume, statut, confirmations. Ni photo, ni auteur, ni texte libre. |
| `GET /api/reports` et `PATCH /api/reports/:id/status` | Modération, réservée à l'équipe : file par statut avec sa taille et l'historique de l'auteur ; valider, rejeter avec un motif, marquer en doublon. `?queue=preuves` donne les photos « après » à vérifier. Repasser un signalement à « validé » le rouvre : la mission et sa preuve sont effacées. |
| `GET /api/reports/missions` | Collecteurs dont le dossier est validé : mes missions en cours, et les dépôts validés à nettoyer, du plus proche au plus loin si `lat` et `lng` sont donnés. Jamais les déchets dangereux, ni ses propres signalements. Avant d'accepter, seulement la fiche publique. |
| `POST /api/reports/:id/accept`, `/decline`, `/release` | Accepter une mission (3 en cours au plus ; le repère et les photos d'origine sont alors lisibles), la refuser, ou l'abandonner. |
| `POST /api/reports/:id/proof` | Photo « après », envoyée à 50 m au plus du dépôt. Le signalement reste « assigné » jusqu'à la vérification de l'équipe. |
| `PATCH /api/reports/:id/proof` | Équipe : accepter la photo (le dépôt passe à « nettoyé ») ou la refuser avec un motif (le collecteur en reprend une). |
| `POST /api/reports/:id/feedback` | L'auteur dit si le nettoyage est complet. Un « non » fait remonter le dépôt en tête de la file « Nettoyés » de l'équipe. |

Les photos sont stockées dans `server/uploads` (ignoré par git). La cible de production est Cloudflare R2 : seul `server/services/storageService.js` est à compléter. Les fonds de carte viennent d'OpenStreetMap pour les essais ; en production, renseigner `VITE_MAP_TILES_URL` et `VITE_MAP_ATTRIBUTION`.

Sur la carte du site, le bouton « Signaler un dépôt » mène à l'application mobile : renseigner `VITE_APP_URL` dans `apps/site/.env`. Sans cette adresse, le bouton propose la waitlist.

### Dossier collecteur

Avant sa première mission, un collecteur dépose son dossier dans l'application (`/dossier`, flow 1, écrans A7 et A8) : pièce d'identité recto et verso, photo de profil, véhicule (type et photo) et compte Mobile Money. Chaque photo part dès qu'elle est prise ; le dossier ne s'envoie que complet. L'équipe le vérifie dans la console (`/collecteurs`, flow 13, écrans R1 et R2) : approuver, demander une correction (photos à refaire et message) ou rejeter avec un motif. Le collecteur est prévenu par WhatsApp.

| Route | Rôle |
|---|---|
| `GET /api/dossiers/mine` | Collecteur : son dossier, et ce qu'il manque avant l'envoi. |
| `POST /api/dossiers/mine/documents/:kind` | Dépose ou remplace une photo (`idFront`, `idBack`, `portrait`, `vehicle`). Formulaire `multipart` : champ `photo`, 2 Mo au plus. |
| `GET /api/dossiers/mine/documents/:kind` | Relit sa propre photo. |
| `PATCH /api/dossiers/mine` | Type de véhicule et compte Mobile Money (opérateur, numéro, titulaire). |
| `POST /api/dossiers/mine/submit` | Envoie le dossier complet : il n'est plus modifiable pendant la vérification. |
| `GET /api/dossiers?status=` | Équipe : file des dossiers envoyés (jamais les brouillons), avec le compte par statut. |
| `GET /api/dossiers/:id/documents/:kind` | Équipe : une photo du dossier. |
| `PATCH /api/dossiers/:id` | Équipe : `approve`, `request` (message et photos à refaire) ou `reject` (motif). La validation ouvre les missions. |

Les photos d'un dossier sont privées : elles sont stockées dans `server/private` (ignoré par git, `PRIVATE_DIR` pour un autre emplacement), hors du dossier servi sous `/uploads`, et ne se lisent que par les deux routes ci-dessus, avec la session du collecteur ou d'un membre de l'équipe.

### Messages WhatsApp

Les codes de vérification, les confirmations de waitlist et les décisions sur un dossier collecteur partent par WhatsApp, via une extension Chrome installée sur un poste de l'équipe : voir [`tools/whatsapp-bridge/README.md`](tools/whatsapp-bridge/README.md). Sans `BRIDGE_TOKEN` dans `server/.env`, rien n'est envoyé ; en développement, le message s'affiche dans la console de l'API.

## Secrets

Aucun fichier `.env` ne doit être committé : ils sont ignorés par git, seuls les `.env.example` (sans valeurs) sont suivis.

## Intégration continue

`.github/workflows/ci.yml` s'exécute sur chaque pull request et sur les branches `main` et `development` : installation, lint s'il existe, tests de l'API ; vérification des types, tests et compilation du front (jetons, composants, site).
