// Content script du pont WhatsApp — envoi sans clic, mode "auto".
//
// Injecté sur web.whatsapp.com. Il ne fait RIEN sauf si le background lui
// confirme qu'un job est associé à CET onglet (ouvert par le pont) : dans ce
// cas, il attend que le composer soit prêt (message pré-rempli par l'URL
// /send?phone=…&text=…), applique un délai aléatoire de 3 à 8 s (anti-spam),
// clique « Envoyer », puis confirme au background qui marque l'item `sent`
// et ferme l'onglet. Un onglet ouvert à la main par le staff n'a pas de job
// → aucun envoi automatique.

(() => {
  // Seules les pages d'envoi pré-rempli nous intéressent.
  if (
    !location.pathname.includes("send") &&
    !location.search.includes("phone=")
  ) {
    return;
  }

  const TIMEOUT_MS = 90 * 1000; // session non connectée, réseau lent…
  const randomDelay = () => 3000 + Math.floor(Math.random() * 5000);
  let done = false;

  /**
   * Bouton « Envoyer » du composer. Le sélecteur `span[data-icon="send"]`
   * est indépendant de la langue de l'interface ; on remonte au bouton.
   */
  function findSendButton() {
    const icon = document.querySelector('span[data-icon="send"]');
    return icon ? icon.closest('button, div[role="button"]') : null;
  }

  function sendOnce() {
    if (done) return;
    const button = findSendButton();
    if (!button) return;
    done = true;

    // Délai aléatoire AVANT le clic : espace les envois successifs (le
    // background n'enchaîne le suivant qu'après confirmation de celui-ci).
    setTimeout(() => {
      button.click();
      // Petit délai après le clic : laisser le message partir réellement
      // avant que le background ne ferme l'onglet.
      setTimeout(() => {
        chrome.runtime.sendMessage({ type: "otp-sent" });
      }, 2500);
    }, randomDelay());
  }

  chrome.runtime.sendMessage({ type: "otp-job" }, (res) => {
    if (!res || !res.itemId) return; // onglet ouvert à la main → inerte.

    // Le composer apparaît quand la conversation est chargée : on observe le
    // DOM plutôt que d'espérer un délai fixe (connexions lentes).
    const observer = new MutationObserver(() => sendOnce());
    observer.observe(document.body, { childList: true, subtree: true });
    sendOnce(); // au cas où le bouton serait déjà présent.

    setTimeout(() => {
      observer.disconnect();
      if (!done) {
        chrome.runtime.sendMessage({ type: "otp-error", reason: "timeout" });
      }
    }, TIMEOUT_MS);
  });
})();
