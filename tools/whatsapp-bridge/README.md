# Pont WhatsApp — extension Chrome

Envoie les messages de Collectam (codes de vérification, confirmations de waitlist) depuis
WhatsApp Web, sans API WhatsApp Business ni fournisseur de SMS. Repris du pont de Bongo Space.

Le pont ne fait que du WhatsApp : une personne sans WhatsApp ne reçoit rien.

## Fonctionnement

1. L'API dépose chaque message dans une file (`server/services/messageService.js`).
2. L'extension, installée sur un poste de l'équipe connecté à WhatsApp Web, relève la file
   chaque minute et agit selon le **mode d'envoi** choisi dans ses réglages.

| Mode | Comportement | Intervention |
|---|---|---|
| **Notification seulement** (défaut) | Notification « N message(s) à envoyer », envoi depuis la fenêtre de l'extension | 2 clics + Entrée |
| **Ouverture auto** | Ouvre l'onglet web.whatsapp.com avec le message pré-rempli | Entrée à presser |
| **Envoi automatique** | Clique « Envoyer » tout seul, ferme l'onglet et passe au suivant | Aucune |

Un seul onglet d'envoi à la fois. En mode automatique, un délai aléatoire de 3 à 8 s précède
chaque envoi, et le message n'est marqué envoyé qu'après le clic. Si la zone de saisie est
introuvable (session WhatsApp déconnectée), l'onglet reste ouvert, une notification prévient
l'équipe et le message sera retenté.

## Installation (équipe uniquement)

1. Côté serveur, renseigner `BRIDGE_TOKEN` et `SITE_URL` dans `server/.env`, puis redémarrer l'API.
2. Dans Chrome : `chrome://extensions` → « Mode développeur » → « Charger l'extension non
   empaquetée » → choisir ce dossier (`tools/whatsapp-bridge`).
3. Ouvrir la fenêtre de l'extension → Réglages :
   - URL de l'API : `https://<domaine-de-l-api>/api` (en local : `http://localhost:5050/api`) ;
   - Jeton : la valeur de `BRIDGE_TOKEN` ;
   - Mode d'envoi.
4. À l'enregistrement, Chrome demande l'accès à l'hôte de l'API : accepter.
5. Rester connecté à https://web.whatsapp.com dans ce navigateur.

## Avant d'activer l'envoi automatique

- Automatiser WhatsApp Web est **contraire aux conditions d'utilisation de WhatsApp** : un envoi
  automatisé détecté peut faire **bannir le numéro**. Utiliser un numéro **dédié** à Collectam,
  jamais un numéro personnel.
- Le pont convient au volume d'un pilote. Pour un envoi garanti et conforme à plus grande
  échelle, la voie officielle est l'API WhatsApp Business : seul `messageService.js` est à changer.
- Le bouton « Envoyer » est repéré par un sélecteur du site WhatsApp Web. S'il change après une
  mise à jour de WhatsApp, le mode automatique s'arrête proprement (90 s, notification, messages
  conservés) : repasser en « Ouverture auto » en attendant.
- Le poste qui héberge l'extension doit rester allumé, avec Chrome ouvert : sinon les messages
  attendent, et un code de vérification expire au bout de 10 minutes.

## Sécurité

- La file n'est lisible qu'avec `BRIDGE_TOKEN` (en-tête `X-Bridge-Token`), comparé en temps
  constant côté serveur. Sans jeton configuré, les routes répondent 503.
- Le jeton est stocké dans `chrome.storage.local` : il ne se synchronise pas avec le compte Google.
- L'extension n'a accès qu'à l'hôte de l'API configuré ; HTTPS obligatoire, sauf `localhost`.
- Les entrées de la file expirent seules : 10 minutes pour un code, 7 jours pour une confirmation.
- Le script injecté dans WhatsApp Web reste inerte sur les onglets ouverts à la main.

## Routes de l'API

| Route | Rôle |
|---|---|
| `GET /api/bridge/outbox` | Messages en attente : `{ success, data: { items: [{ id, phone, message, kind }] } }` |
| `POST /api/bridge/outbox/:id/sent` | Marque un message comme envoyé |
