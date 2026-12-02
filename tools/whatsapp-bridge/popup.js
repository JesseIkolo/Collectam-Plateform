// Popup du pont WhatsApp. Relève les messages en attente via l'API
// (X-Bridge-Token), ouvre web.whatsapp.com pré-rempli, puis marque envoyé.

const listEl = document.getElementById("list");
const statusEl = document.getElementById("status");
const apiUrlEl = document.getElementById("apiUrl");
const tokenEl = document.getElementById("token");
const modeEl = document.getElementById("mode");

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
  if (!apiUrl || !token) {
    throw new Error("Configurez l'URL de l'API et le jeton (Réglages).");
  }
  if (!(await hostGranted(apiUrl))) {
    throw new Error(
      "Accès à l'API non autorisé : ouvrez les Réglages et cliquez sur Enregistrer.",
    );
  }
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

function waLink(phone, message) {
  // web.whatsapp.com attend le numéro SANS « + » ni espaces.
  const digits = phone.replace(/\D/g, "");
  return `https://web.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(message)}`;
}

async function refresh() {
  statusEl.textContent = "";
  try {
    const { items } = await api("/bridge/outbox");
    if (items.length === 0) {
      listEl.innerHTML = '<p class="empty">Aucun code en attente. ✓</p>';
      return;
    }
    listEl.innerHTML = "";
    for (const item of items) {
      const div = document.createElement("div");
      div.className = "otp";
      const phone = document.createElement("div");
      phone.className = "phone";
      phone.textContent = item.phone;
      const msg = document.createElement("div");
      msg.className = "msg";
      msg.textContent = item.message;
      const btn = document.createElement("button");
      btn.textContent = "Envoyer via WhatsApp Web";
      btn.addEventListener("click", async () => {
        // Ouvre l'onglet pré-rempli PUIS marque envoyé (l'humain n'a plus
        // qu'à valider l'envoi dans WhatsApp Web).
        await chrome.tabs.create({ url: waLink(item.phone, item.message) });
        try {
          await api(`/bridge/outbox/${item.id}/sent`, { method: "POST" });
        } catch {
          // Non bloquant : le message ré-apparaîtra si non marqué.
        }
        void refresh();
      });
      div.append(phone, msg, btn);
      listEl.append(div);
    }
  } catch (err) {
    statusEl.textContent = err.message;
    listEl.innerHTML = "";
  }
}

/**
 * Motif d'accès pour l'hôte de l'API. L'extension ne déclare plus
 * d'accès à tous les sites HTTPS : elle demande, à
 * l'enregistrement, l'accès à CE seul hôte (sans port : tous les ports de cet
 * hôte). HTTPS obligatoire, sauf localhost pour le développement.
 */
function hostPattern(apiUrl) {
  let url;
  try {
    url = new URL(apiUrl);
  } catch {
    return null;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    return null;
  }
  return `${url.protocol}//${url.hostname}/*`;
}

document.getElementById("save").addEventListener("click", () => {
  const apiUrl = apiUrlEl.value.trim().replace(/\/$/, "");
  const pattern = hostPattern(apiUrl);
  if (!pattern) {
    statusEl.textContent = "URL de l'API invalide (HTTPS obligatoire).";
    return;
  }
  // 1) Enregistrer D'ABORD : la fenêtre d'autorisation de Chrome ferme le
  //    popup, et avec lui tout code qui attendrait sa réponse (0.3.0 perdait
  //    ainsi les réglages). L'écriture part immédiatement vers le navigateur.
  void chrome.storage.local.set({
    apiUrl,
    token: tokenEl.value.trim(),
    // Mode d'envoi : notify (manuel) | open | auto.
    mode: modeEl.value,
  });
  // 2) Puis demander l'accès à CET hôte, dans le clic (Chrome l'exige). Le
  //    retrait des anciens hôtes est fait par le service worker.
  statusEl.textContent = "Réglages enregistrés.";
  chrome.permissions
    .request({ origins: [pattern] })
    .then((granted) => {
      statusEl.textContent = granted
        ? "Réglages enregistrés."
        : "Réglages enregistrés, mais accès à l'API refusé : cliquez à nouveau sur Enregistrer.";
      if (granted) void refresh();
    })
    .catch(() => {
      statusEl.textContent =
        "Réglages enregistrés, mais la demande d'accès a échoué.";
    });
});

void (async () => {
  const { apiUrl, token, mode } = await getConfig();
  apiUrlEl.value = apiUrl;
  tokenEl.value = token;
  modeEl.value = mode;
  void refresh();
})();
