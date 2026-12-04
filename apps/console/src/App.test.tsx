import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import i18n from "./i18n";

type Handler = (body: Record<string, unknown>) => { status?: number; body: unknown };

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

const admin = { id: "u1", name: "Flore Ngo", firstName: "Flore", phone: "+237699123456", role: "admin" };

beforeEach(async () => {
  window.history.pushState({}, "", "/");
  await i18n.changeLanguage("fr");
});
afterEach(() => vi.unstubAllGlobals());

describe("connexion web", () => {
  it("passe par le code puis ouvre le tableau de bord, menu à gauche", async () => {
    const calls = mockApi({
      "/auth/web/login": () => ({ body: { twoFactor: true, challengeToken: "defi", maskedPhone: "+237 6 •• •• •• 56", resendIn: 45 } }),
      "/auth/web/verify": () => ({ body: { user: admin } }),
    });
    render(<App />);
    const ui = userEvent.setup();

    await ui.type(await screen.findByLabelText("Numéro de téléphone"), "699123456");
    await ui.type(screen.getByLabelText("Mot de passe"), "collecte-Douala-2026");
    await ui.click(screen.getByText("Rester connecté"));
    await ui.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(await screen.findByText("Saisissez le code envoyé sur WhatsApp au +237 6 •• •• •• 56.")).toBeInTheDocument();
    await ui.click(screen.getByText("Faire confiance à cet appareil 30 jours"));
    await ui.click(screen.getByLabelText("Chiffre 1 sur 6"));
    await ui.keyboard("482913");

    expect(await screen.findByRole("heading", { name: "Bonjour Flore" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Navigation principale" })).toBeInTheDocument();
    expect(calls.find((c) => c.path === "/auth/web/login")?.body).toEqual({ phone: "+237699123456", password: "collecte-Douala-2026", remember: true, lang: "fr" });
    expect(calls.find((c) => c.path === "/auth/web/verify")?.body).toEqual({ challengeToken: "defi", code: "482913", trustDevice: true });
  });

  it("affiche l'erreur d'identifiants et vide le mot de passe", async () => {
    mockApi({ "/auth/web/login": () => ({ status: 401, body: { reason: "credentials" } }) });
    render(<App />);
    const ui = userEvent.setup();
    await ui.type(await screen.findByLabelText("Numéro de téléphone"), "699123456");
    await ui.type(screen.getByLabelText("Mot de passe"), "mauvais");
    await ui.click(screen.getByRole("button", { name: "Se connecter" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Numéro ou mot de passe incorrect.");
    expect(screen.getByLabelText("Mot de passe")).toHaveValue("");
  });

  it("refuse l'accès à un compte ménage déjà connecté", async () => {
    mockApi({ "/auth/me": () => ({ body: { user: { ...admin, role: "user", profile: "menage" } } }) });
    render(<App />);
    expect(await screen.findByText("Cet espace est réservé aux professionnels")).toBeInTheDocument();
  });
});

describe("mot de passe oublié", () => {
  it("vérifie les règles avant d'envoyer, puis connecte", async () => {
    const calls = mockApi({
      "/auth/web/password/request": () => ({ body: { maskedPhone: "+237 6 •• •• •• 56", resendIn: 45 } }),
      "/auth/web/password/reset": () => ({ body: { user: admin } }),
    });
    render(<App />);
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("link", { name: "Mot de passe oublié ?" }));
    await ui.type(screen.getByLabelText("Numéro de téléphone"), "699123456");
    await ui.click(screen.getByRole("button", { name: "Recevoir le code" }));

    await ui.click(await screen.findByLabelText("Chiffre 1 sur 6"));
    await ui.keyboard("482913");
    await ui.type(screen.getByLabelText("Nouveau mot de passe"), "court1");
    await ui.click(screen.getByRole("button", { name: "Enregistrer et se connecter" }));
    expect(await screen.findByText("Ce mot de passe ne respecte pas encore toutes les règles.")).toBeInTheDocument();
    expect(calls.some((c) => c.path === "/auth/web/password/reset")).toBe(false);

    await ui.clear(screen.getByLabelText("Nouveau mot de passe"));
    await ui.type(screen.getByLabelText("Nouveau mot de passe"), "nouveau-secret-2027");
    await ui.type(screen.getByLabelText("Confirmer le mot de passe"), "nouveau-secret-2027");
    await ui.click(screen.getByRole("button", { name: "Enregistrer et se connecter" }));
    expect(await screen.findByRole("heading", { name: "Bonjour Flore" })).toBeInTheDocument();
    expect(calls.find((c) => c.path === "/auth/web/password/reset")?.body).toEqual({ phone: "+237699123456", code: "482913", password: "nouveau-secret-2027" });
  });
});
