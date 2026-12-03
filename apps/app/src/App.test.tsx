import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import i18n from "./i18n";

// La carte Leaflet n'a pas d'intérêt sous jsdom.
vi.mock("@collectam/map", () => ({ default: ({ label }: { label: string }) => <div role="group" aria-label={label} /> }));

type Handler = (body: Record<string, unknown>) => { status?: number; body: unknown };

// Fausse API : une réponse par route, et la liste des appels reçus.
function mockApi(routes: Record<string, Handler>) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api/, "");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ path, body });
    const handler = routes[path];
    const result = handler ? handler(body) : { status: 401, body: { message: "non connecté" } };
    return new Response(JSON.stringify(result.body), { status: result.status ?? 200, headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

const user = { id: "u1", name: "Clarisse Ngo Nlend", firstName: "Clarisse", phone: "+237699123456", role: "user", profile: "menage", quartier: "Bonamoussadi" };

beforeEach(async () => {
  window.sessionStorage.clear();
  window.history.pushState({}, "", "/");
  await i18n.changeLanguage("fr");
});
afterEach(() => vi.unstubAllGlobals());

describe("inscription", () => {
  it("mène de l'accueil à l'écran de bienvenue", async () => {
    const calls = mockApi({
      "/auth/phone/request": () => ({ body: { channel: "whatsapp", expiresIn: 600, resendIn: 45 } }),
      "/auth/phone/verify": () => ({ body: { registered: false, registrationToken: "jeton", expiresIn: 1800 } }),
      "/auth/phone/register": () => ({ status: 201, body: { user, fromWaitlist: true } }),
    });
    render(<App />);
    const ui = userEvent.setup();

    await ui.click(await screen.findByRole("button", { name: "Créer un compte" }));
    await ui.click(screen.getByRole("radio", { name: /Ménage/ }));
    await ui.click(screen.getByRole("button", { name: "Continuer" }));

    await ui.type(screen.getByLabelText("Numéro WhatsApp"), "699123456");
    await ui.click(screen.getByRole("button", { name: "Recevoir le code" }));
    expect(await screen.findByText("Votre accord est nécessaire pour créer un compte.")).toBeInTheDocument();
    await ui.click(screen.getByText("J’accepte les CGU et la politique de confidentialité"));
    await ui.click(screen.getByRole("button", { name: "Recevoir le code" }));

    await ui.click(await screen.findByLabelText("Chiffre 1 sur 6"));
    await ui.keyboard("482913");

    await ui.type(await screen.findByLabelText("Nom complet"), "Clarisse Ngo Nlend");
    await ui.type(screen.getByLabelText("Quartier"), "Bonamoussadi");
    await ui.click(screen.getByRole("button", { name: "Créer mon compte" }));
    expect(await screen.findByText("Indiquez un point de repère près de chez vous.")).toBeInTheDocument();
    await ui.type(screen.getByLabelText("Point de repère"), "Derrière la pharmacie");
    await ui.click(screen.getByRole("button", { name: "Créer mon compte" }));

    expect(await screen.findByRole("heading", { name: "Bienvenue, Clarisse !" })).toBeInTheDocument();
    expect(screen.getByText("+100 points de bienvenue")).toBeInTheDocument();

    expect(calls.find((c) => c.path === "/auth/phone/request")?.body).toEqual({ phone: "+237699123456", lang: "fr" });
    expect(calls.find((c) => c.path === "/auth/phone/verify")?.body).toEqual({ phone: "+237699123456", code: "482913" });
    expect(calls.find((c) => c.path === "/auth/phone/register")?.body).toMatchObject({ registrationToken: "jeton", profile: "menage", name: "Clarisse Ngo Nlend", quartier: "Bonamoussadi", landmark: "Derrière la pharmacie", lang: "fr" });
  });
});

describe("connexion", () => {
  it("affiche le nombre d'essais restants puis ouvre la carte d'accueil", async () => {
    let attempts = 0;
    mockApi({
      "/auth/phone/request": () => ({ body: { channel: "whatsapp", expiresIn: 600, resendIn: 45 } }),
      "/auth/phone/verify": () => (attempts++ === 0
        ? { status: 400, body: { reason: "invalid", attemptsLeft: 2 } }
        : { body: { registered: true, user } }),
      "/reports/map": () => ({ body: { reports: [], stats: { reported: 0, cleaned: 0, quartiers: 0 } } }),
      "/reports/mine": () => ({ body: { reports: [] } }),
    });
    render(<App />);
    const ui = userEvent.setup();

    await ui.click(await screen.findByRole("button", { name: "J’ai déjà un compte" }));
    await ui.type(screen.getByLabelText("Numéro WhatsApp"), "699123456");
    await ui.click(screen.getByRole("button", { name: "Recevoir le code" }));

    await ui.click(await screen.findByLabelText("Chiffre 1 sur 6"));
    await ui.keyboard("000000");
    expect(await screen.findByText("Code incorrect · 2 essais restants")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByLabelText("Chiffre 1 sur 6")).toHaveValue(""));
    await ui.click(screen.getByLabelText("Chiffre 1 sur 6"));
    await ui.keyboard("482913");
    expect(await screen.findByRole("heading", { level: 1, name: "Carte des dépôts · Bonamoussadi, Douala" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Aucun dépôt signalé pour l’instant" })).toBeInTheDocument();
  });

  it("refuse un numéro invalide sans appeler l'API", async () => {
    const calls = mockApi({});
    render(<App />);
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "J’ai déjà un compte" }));
    await ui.type(screen.getByLabelText("Numéro WhatsApp"), "233");
    await ui.click(screen.getByRole("button", { name: "Recevoir le code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Indiquez un numéro camerounais");
    expect(calls.some((c) => c.path === "/auth/phone/request")).toBe(false);
  });
});
