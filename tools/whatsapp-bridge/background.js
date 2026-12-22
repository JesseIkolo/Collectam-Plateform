// Service worker du pont WhatsApp.
//
// Trois modes (réglage `mode` du popup) :
//  - "notify" : notification seulement, envoi manuel depuis le popup (historique) ;
//  - "open"   : ouvre AUTOMATIQUEMENT l'onglet web.whatsapp.com
//               pré-rempli (il ne reste qu'à presser Entrée) ;
//  - "auto"   : le content script clique « Envoyer » tout seul
//               (délai aléatoire 3-8 s avant chaque envoi, un à la fois).
//
// File STRICTEMENT séquentielle : jamais plus d'un onglet d'envoi ouvert.
// Marquage `sent` : en "open" dès l'ouverture (même sémantique que le clic
// popup) ; en "auto" seulement après le clic confirmé par le content script.

const POLL_ALARM = "poll-otp";

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: 1 });
  void pruneApiHosts();
});

// Accès réseau limité à l'hôte de l'API configuré. Fait ici et non
// dans le popup, que la fenêtre d'autorisation de Chrome ferme. Seuls les
// accès OPTIONNELS aux hôtes d'API sont retirés : web.whatsapp.com (script
// de contenu) est obligatoire et ne peut pas l'être.
async function pruneApiHosts() {
  const { apiUrl } = await getConfig();
  let keep = null;
  try {
    const url = new URL(apiUrl);
    keep = `${url.protocol}//${url.hostname}/*`;
  } catch {
    return; // Pas encore configurée : on ne retire rien.
  }
  const { origins = [] } = await chrome.permissions.getAll();
  for (const origin of origins) {
    if (origin === keep || origin.includes("web.whatsapp.com")) continue;
    try {
      await chrome.permissions.remove({ origins: [origin] });
    } catch {
      // Accès obligatoire ou déjà retiré : on passe au suivant.
    }
  }
}

chrome.permissions.onAdded.addListener(() => void pruneApiHosts());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.apiUrl) void pruneApiHosts();
});

const CONFIG_KEYS = ["apiUrl", "token", "mode"];

// Réglages en stockage LOCAL : `storage.sync` recopiait le jeton du
// pont sur le compte Google et tous les Chrome qui y sont connectés. Migration
// unique depuis `sync` (versions ≤ 0.2), puis effacement de la copie synchro.
async function getConfig() {
  let cfg = await chrome.storage.local.get(CONFIG_KEYS);
  if (!cfg.apiUrl && !cfg.token) {
    const legacy = await chrome.storage.sync.get(CONFIG_KEYS);
    if (legacy.apiUrl || legacy.token) {
      await chrome.storage.local.set(legacy);
      await chrome.storage.sync.remove(CONFIG_KEYS);
      cfg = legacy;
    }
  }
  const { apiUrl, token, mode } = cfg;
  return { apiUrl: apiUrl || "", token: token || "", mode: mode || "notify" };
}

/** Vrai si l'utilisateur a accordé l'accès à l'hôte de l'API. */
async function hostGranted(apiUrl) {
  try {
    const url = new URL(apiUrl);
    return await chrome.permissions.contains({
      origins: [`${url.protocol}//${url.hostname}/*`],
    });
  } catch {
    return false;
  }
}

async function api(path, options = {}) {
  const { apiUrl, token } = await getConfig();
  if (!apiUrl || !token) throw new Error("non configuré");
  // Accès à l'hôte de l'API accordé depuis le popup. Après la mise à
  // jour 0.3, il faut ré-enregistrer les réglages une fois.
  if (!(await hostGranted(apiUrl))) throw new Error("accès API non autorisé");
  const res = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: { "X-Bridge-Token": token, ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    throw new Error(body?.error?.message || `Erreur HTTP ${res.status}`);
  }
  return body.data;
}

// web.whatsapp.com attend le numéro SANS « + » ni espaces.
function waLink(phone, message) {
  const digits = phone.replace(/\D/g, "");
  return `https://web.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(message)}`;
}

/** Onglet d'envoi déjà ouvert ? (un seul à la fois — file séquentielle). */
async function findSendTab() {
  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  return tabs.find((t) => (t.url || "").includes("/send")) || null;
}

function notify(id, title, message) {
  chrome.notifications.create(id, {
    type: "basic",
    iconUrl: "icon128.png",
    title,
    message,
    priority: 2,
  });
}

/**
 * Traite le prochain message en attente selon le mode. Un item à la fois : le
 * suivant part quand l'envoi courant est confirmé (auto) ou au tick suivant.
 */
async function processNext() {
  const { mode } = await getConfig();
  let items;
  try {
    ({ items } = await api("/bridge/outbox"));
  } catch {
    return; // API injoignable / non configurée : prochain tick.
  }
  if (!items || items.length === 0) return;

  if (mode === "notify") {
    notify(
      "otp-pending",
      "Collectam — messages en attente",
      `${items.length} message(s) à envoyer via WhatsApp Web.`,
    );
    return;
  }

  // Un seul onglet d'envoi à la fois : si un envoi est en cours, on attend.
  if (await findSendTab()) return;

  const item = items[0];
  const tab = await chrome.tabs.create({
    url: waLink(item.phone, item.message),
    // "open" : l'humain doit presser Entrée → onglet au premier plan.
    // "auto" : arrière-plan, le content script s'en charge.
    active: mode === "open",
  });

  if (mode === "open") {
    // Même sémantique que le clic du popup : marqué envoyé à l'ouverture
    // (l'humain valide dans WhatsApp). Un item par cycle — pas d'avalanche.
    try {
      await api(`/bridge/outbox/${item.id}/sent`, { method: "POST" });
    } catch {
      // Non marqué : l'item réapparaîtra au prochain tick.
    }
  } else {
    // "auto" : le content script demandera ce job et confirmera l'envoi.
    await chrome.storage.session.set({ [`job:${tab.id}`]: item.id });
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== POLL_ALARM) return;
  await processNext();
});

// Dialogue avec le content script (mode "auto").
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const tabId = sender.tab?.id;
    const key = `job:${tabId}`;

    if (msg?.type === "otp-job") {
      // Le content script demande s'il a un envoi à effectuer sur cet onglet.
      const stored = await chrome.storage.session.get(key);
      sendResponse({ itemId: stored[key] || null });
      return;
    }

    if (msg?.type === "otp-sent") {
      // Envoi confirmé : marquer `sent`, fermer l'onglet, enchaîner le
      // suivant (le délai anti-spam de 3-8 s est appliqué PAR le content
      // script avant chaque clic — l'enchaînement reste donc espacé).
      const stored = await chrome.storage.session.get(key);
      if (stored[key]) {
        try {
          await api(`/bridge/outbox/${stored[key]}/sent`, {
            method: "POST",
          });
        } catch {
          // Non marqué : réapparaîtra ; on ferme quand même l'onglet.
        }
        await chrome.storage.session.remove(key);
      }
      if (tabId != null) {
        try {
          await chrome.tabs.remove(tabId);
        } catch {
          // Onglet déjà fermé par l'utilisateur.
        }
      }
      sendResponse({ ok: true });
      await processNext();
      return;
    }

    if (msg?.type === "otp-error") {
      // Composer introuvable (session WhatsApp déconnectée ?). On libère le
      // job (l'item reste `pending` côté API et sera retenté), on LAISSE
      // l'onglet ouvert pour que le staff voie le problème, et on alerte.
      await chrome.storage.session.remove(key);
      notify(
        "otp-error",
        "Pont WhatsApp — envoi impossible",
        msg.reason === "timeout"
          ? "Composer introuvable. Êtes-vous connecté à WhatsApp Web ?"
          : "Échec de l'envoi automatique. Vérifiez l'onglet WhatsApp.",
      );
      sendResponse({ ok: true });
      return;
    }
  })();
  return true; // réponse asynchrone
});
