import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import i18n from "../i18n";

vi.mock("@collectam/map", () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));

const manager = { id: "u1", name: "Flore Ngo", firstName: "Flore", phone: "+237699123456", role: "manager" };
const recent = new Date(Date.now() - 12 * 60 * 1000).toISOString();
const report = (over: Record<string, unknown>) => ({
  id: "665f00000000000000a1b2c3", lat: 4.0434, lng: 9.7437, accuracy: 8, quartier: "Ndokoti", landmark: "Derrière la station-service",
  photos: ["/uploads/reports/aaa.jpg", "/uploads/reports/bbb.jpg"], types: ["encombrants", "plastiques"], volume: "camion", place: "voie_publique",
  status: "en_verification", confirmations: 4, createdAt: recent, reporter: { name: "Mireille N.", profile: "menage", total: 12, validated: 11 }, ...over,
});
const second = report({ id: "665f00000000000000d4e5f6", quartier: "Bépanda", types: ["dangereux"], hazard: "medical", photos: ["/uploads/reports/ccc.jpg"], confirmations: 0, accuracy: 0, landmark: undefined, reporter: { name: "Junior B.", profile: "collecteur", total: 1, validated: 0 } });

function mockApi({ user = manager, queue = [report({}), second], nearby = [] as unknown[] } = {}) {
  const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api/, "");
    const method = init?.method ?? "GET";
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (path === "/auth/me") return json({ user });
    if (path.startsWith("/reports?status=")) return json({ reports: path.endsWith("en_verification") ? queue : [], counts: { en_verification: queue.length, valide: 3, assigne: 0, nettoye: 0, rejete: 1, doublon: 0 } });
    if (path.startsWith("/reports/nearby")) return json({ reports: nearby });
    if (method === "PATCH") return json({ report: { id: "x", status: "valide" } });
    return json({ message: "inconnu" }, 404);
  }));
  return calls;
}

beforeEach(async () => {
  window.history.pushState({}, "", "/signalements");
  await i18n.changeLanguage("fr");
});
afterEach(() => vi.unstubAllGlobals());

describe("modération des signalements", () => {
  it("montre la file et le détail du premier signalement, sans numéro de téléphone", async () => {
    mockApi();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Signalements" })).toBeInTheDocument();
    expect(await screen.findByRole("radio", { name: "À vérifier · 2" })).toBeChecked();
    expect(screen.getByRole("link", { name: "Signalements" })).toHaveAttribute("aria-current", "page");

    const queue = screen.getByRole("region", { name: "File des signalements" });
    expect(within(queue).getAllByRole("listitem")).toHaveLength(2);
    expect(within(queue).getByRole("button", { name: /Bépanda · Dangereux ou médicaux/ })).toHaveTextContent("Dangereux");

    const detail = screen.getByRole("region", { name: "Signalement sélectionné" });
    expect(within(detail).getByRole("heading", { name: "Ndokoti · #A1B2C3" })).toBeInTheDocument();
    expect(within(detail).getByText("GPS ± 8 m · Derrière la station-service")).toBeInTheDocument();
    expect(within(detail).getByText("Encombrants · Plastiques · un camion")).toBeInTheDocument();
    expect(within(detail).getByText("Signalements envoyés : 12 · retenus : 11")).toBeInTheDocument();
    expect(within(detail).getByText("4 personnes sur place")).toBeInTheDocument();
    expect(within(detail).getAllByRole("img", { name: /Photo \d sur 2 du dépôt/ })).toHaveLength(2);
    expect(detail).not.toHaveTextContent("+237");
  });

  it("valide un signalement, qui quitte la file, puis passe au suivant", async () => {
    const calls = mockApi();
    render(<App />);
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "Valider" }));

    expect(await screen.findByText("Signalement validé : il est maintenant sur la carte publique.")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")).toMatchObject({ path: "/reports/665f00000000000000a1b2c3/status", body: { status: "valide" } });
    expect(within(screen.getByRole("region", { name: "File des signalements" })).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: "À vérifier · 1" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Validés · 4" })).toBeInTheDocument();
    // Le suivant est un repère placé à la main, d'un déchet médical.
    const detail = screen.getByRole("region", { name: "Signalement sélectionné" });
    expect(within(detail).getByRole("heading", { name: "Bépanda · #D4E5F6" })).toBeInTheDocument();
    expect(within(detail).getByText("Repère placé à la main")).toBeInTheDocument();
    expect(within(detail).getByText("Médical")).toBeInTheDocument();
  });

  it("n'envoie pas un rejet sans motif, puis envoie le texte destiné à l'auteur", async () => {
    const calls = mockApi();
    render(<App />);
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "Rejeter" }));
    await ui.click(screen.getByRole("button", { name: "Confirmer le rejet" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choisissez un motif.");
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);

    await ui.click(screen.getByRole("radio", { name: "Photo floue" }));
    expect(screen.getByText("La photo est trop floue pour reconnaître le dépôt.")).toBeInTheDocument();
    await ui.click(screen.getByRole("button", { name: "Confirmer le rejet" }));
    expect(await screen.findByText("Signalement rejeté. La personne verra le motif dans l’application.")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ status: "rejete", reason: "La photo est trop floue pour reconnaître le dépôt." });
  });

  it("rattache un doublon à un signalement proche, jamais à lui-même", async () => {
    const calls = mockApi({ nearby: [
      { id: "665f00000000000000a1b2c3", quartier: "Ndokoti", types: ["encombrants"], status: "en_verification", confirmations: 4, createdAt: recent, distance: 0 },
      { id: "665f0000000000000000beef", quartier: "Ndokoti", types: ["encombrants"], status: "valide", confirmations: 2, createdAt: recent, distance: 18 },
    ] });
    render(<App />);
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "Doublon" }));
    const choices = await screen.findByRole("radiogroup", { name: "Signalement d’origine" });
    expect(within(choices).getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Rattacher à ce signalement" })).toBeDisabled();
    await ui.click(within(choices).getByRole("radio", { name: /#00BEEF.*À 18 m · il y a 12 minutes · Validé/ }));
    await ui.click(screen.getByRole("button", { name: "Rattacher à ce signalement" }));
    expect(await screen.findByText("Signalement rattaché à l’original.")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ status: "doublon", duplicateOf: "665f0000000000000000beef" });
    expect(calls.find((c) => c.path.startsWith("/reports/nearby"))?.path).toBe("/reports/nearby?lat=4.0434&lng=9.7437&radius=150");
  });

  it("dit que la décision n'a pas été enregistrée quand l'API échoue", async () => {
    mockApi();
    render(<App />);
    const ui = userEvent.setup();
    const approve = await screen.findByRole("button", { name: "Valider" });
    const real = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => (init?.method === "PATCH" ? new Response("{}", { status: 500 }) : real(url, init)));
    await ui.click(approve);
    expect(await screen.findByRole("alert")).toHaveTextContent("La décision n’a pas été enregistrée.");
    expect(within(screen.getByRole("region", { name: "File des signalements" })).getAllByRole("listitem")).toHaveLength(2);
  });

  it("n'ouvre pas la modération à une entreprise", async () => {
    mockApi({ user: { ...manager, role: "user", profile: "entreprise" } as typeof manager });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Bonjour Flore" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Signalements" })).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });
});
