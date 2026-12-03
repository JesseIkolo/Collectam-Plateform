import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { locate, QUARTIER_COORDS } from "@collectam/geo";
import i18n from "../i18n";
import { AuthProvider } from "../lib/auth";
import Home, { pointsOf } from "./Home";

// La carte Leaflet n'a pas d'intérêt sous jsdom : on vérifie ce que l'écran lui confie.
vi.mock("@collectam/map", () => ({
  default: ({ markers, selectedId, label, center, position, onMarkerClick }: {
    markers: { id: string; label: string; colorVar: string }[]; selectedId?: string | null; label: string;
    center: { lat: number; lng: number }; position?: object | null; onMarkerClick?: (id: string) => void;
  }) => (
    <div role="group" aria-label={label} data-selected={selectedId ?? ""} data-center={`${center.lat},${center.lng}`} data-position={position ? "oui" : "non"}>
      {markers.map((m) => <button key={m.id} type="button" data-color={m.colorVar} onClick={() => onMarkerClick?.(m.id)}>{m.label}</button>)}
    </div>
  ),
}));
vi.mock("@collectam/geo", async (original) => ({ ...(await original<typeof import("@collectam/geo")>()), locate: vi.fn() }));

const user = { id: "u1", name: "Clarisse Ngo Nlend", firstName: "Clarisse", phone: "+237699123456", role: "user", profile: "menage", quartier: "Bonamoussadi" };
const recent = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
const reports = [
  { id: "a1", lat: 4.0434, lng: 9.7437, types: ["encombrants", "plastiques"], status: "assigne", quartier: "Ndokoti", createdAt: recent },
  { id: "b2", lat: 4.0525, lng: 9.6963, types: ["dangereux"], status: "valide", quartier: "Akwa", createdAt: recent },
  { id: "c3", lat: 4.0817, lng: 9.7545, types: ["vegetaux"], status: "nettoye", quartier: "Makepe", createdAt: recent },
];
// Les miens : un en vérification (visible de moi seule), un déjà public (présent aussi sur la carte) et un rejeté (absent).
const mine = [
  { id: "m1", lat: 4.09, lng: 9.74, types: ["plastiques"], volume: "sacs", status: "en_verification", quartier: "Bonamoussadi", photos: [], confirmations: 0, createdAt: recent },
  { id: "a1", lat: 4.0434, lng: 9.7437, types: ["encombrants", "plastiques"], volume: "camion", status: "assigne", quartier: "Ndokoti", photos: [], confirmations: 2, createdAt: recent },
  { id: "r9", lat: 4.05, lng: 9.7, types: ["gravats"], volume: "sacs", status: "rejete", quartier: "Akwa", photos: [], confirmations: 0, createdAt: recent },
];
const stats = { reported: 3, cleaned: 1, quartiers: 3 };

/** Fausse API. `map` à null : la carte ne répond pas. Renvoie les appels reçus. */
function mockApi(options: { map?: (() => unknown) | null; mine?: unknown[]; confirm?: unknown } = {}) {
  const calls: { method: string; path: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api/, "");
    calls.push({ method: init?.method ?? "GET", path });
    if (path === "/auth/me") return Response.json({ user });
    if (path === "/reports/map") {
      const map = options.map === undefined ? { reports, stats } : options.map?.();
      return map ? Response.json(map) : new Response("{}", { status: 500 });
    }
    if (path === "/reports/mine") return Response.json({ reports: options.mine ?? mine });
    if (path === "/reports/b2/confirm") return Response.json(options.confirm ?? { confirmations: 3, already: false });
    return new Response("{}", { status: 404 });
  }));
  return calls;
}

const open = () => render(
  <AuthProvider>
    <MemoryRouter initialEntries={["/accueil"]}>
      <Routes>
        <Route path="/accueil" element={<Home />} />
        <Route path="/signaler" element={<p>Écran de signalement</p>} />
      </Routes>
    </MemoryRouter>
  </AuthProvider>,
);

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => { vi.unstubAllGlobals(); vi.mocked(locate).mockReset(); });

describe("pointsOf", () => {
  it("ajoute mes signalements en vérification aux dépôts publics, sans doublon", () => {
    const points = pointsOf(reports as never, mine as never);
    expect(points.map((p) => [p.id, p.kind, p.stage, p.mine])).toEqual([
      ["m1", "pending", "pending", true],
      ["a1", "assigned", "assigned", true],
      ["b2", "danger", "reported", false],
      ["c3", "cleaned", "cleaned", false],
    ]);
  });
});

describe("carte d'accueil", () => {
  it("s'ouvre sur le quartier du compte, avec les chiffres et les dépôts, puis filtre par type", async () => {
    mockApi();
    open();
    const ui = userEvent.setup();
    expect(await screen.findByRole("heading", { level: 1, name: "Carte des dépôts · Bonamoussadi, Douala" })).toBeInTheDocument();
    const map = await screen.findByRole("group", { name: "Carte de Douala : 4 dépôts affichés" });
    const home = QUARTIER_COORDS.find((q) => q.name === "Bonamoussadi")!;
    expect(map).toHaveAttribute("data-center", `${home.lat},${home.lng}`);
    expect(screen.getByText("signalés").nextSibling).toHaveTextContent("3");
    expect(within(screen.getByRole("list", { name: "Légende des repères" })).getAllByRole("listitem").map((li) => li.textContent?.trim())).toEqual(["Signalé", "Pris en charge", "Nettoyé", "Dangereux", "En vérification"]);
    expect(screen.getByRole("button", { name: /Akwa · Dangereux ou médicaux/ })).toHaveAttribute("data-color", "--color-bg-danger");

    await ui.click(screen.getByRole("radio", { name: "Plastiques" }));
    expect(screen.getByRole("group", { name: "Carte de Douala : 2 dépôts affichés" })).toBeInTheDocument();
    await ui.click(screen.getByRole("radio", { name: "Gravats et BTP" }));
    expect(screen.getByText("Aucun dépôt de ce type sur la carte.")).toBeInTheDocument();

    await ui.click(screen.getByRole("button", { name: "Signaler un dépôt" }));
    expect(screen.getByText("Écran de signalement")).toBeInTheDocument();
  });

  it("ouvre la fiche d'un dépôt, permet de confirmer l'avoir vu, puis la referme", async () => {
    const calls = mockApi();
    open();
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: /Akwa · Dangereux ou médicaux/ }));
    const sheet = screen.getByRole("region", { name: "Dépôt sélectionné" });
    expect(within(sheet).getByRole("heading", { name: "Dangereux ou médicaux" })).toHaveFocus();
    expect(within(sheet).getByText("Akwa · Signalé il y a 2 heures")).toBeInTheDocument();
    expect(within(sheet).getByText("Signalé")).toBeInTheDocument();
    expect(within(sheet).getByText("Déchet dangereux : ne le touchez pas et tenez les enfants à distance.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Carte de Douala/ })).toHaveAttribute("data-selected", "b2");
    expect(screen.getByRole("group", { name: /Carte de Douala/ })).toHaveAttribute("data-center", "4.0525,9.6963");

    await ui.click(within(sheet).getByRole("button", { name: "Je l’ai vu aussi" }));
    expect(await within(sheet).findByRole("status")).toHaveTextContent("Merci, c’est confirmé. Votre confirmation aide l’équipe à traiter ce dépôt en priorité.");
    expect(calls).toContainEqual({ method: "POST", path: "/reports/b2/confirm" });
    expect(within(sheet).queryByRole("button", { name: "Je l’ai vu aussi" })).not.toBeInTheDocument();
    // Le bouton de signalement reste visible sous la fiche.
    expect(screen.getByRole("button", { name: "Signaler un dépôt" })).toBeInTheDocument();

    await ui.click(within(sheet).getByRole("button", { name: "Fermer la fiche" }));
    expect(screen.queryByRole("region", { name: "Dépôt sélectionné" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Dépôts à Douala" })).toBeInTheDocument();
  });

  it("dit quand la confirmation avait déjà été donnée", async () => {
    mockApi({ confirm: { confirmations: 3, already: true } });
    open();
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: /Akwa · Dangereux ou médicaux/ }));
    await ui.click(screen.getByRole("button", { name: "Je l’ai vu aussi" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Vous aviez déjà confirmé ce dépôt.");
  });

  it("ne propose pas de confirmer mes propres signalements ni un dépôt nettoyé", async () => {
    mockApi();
    open();
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: /Bonamoussadi · Plastiques/ }));
    let sheet = screen.getByRole("region", { name: "Dépôt sélectionné" });
    expect(within(sheet).getByText("En vérification")).toBeInTheDocument();
    expect(within(sheet).getByText(/Personne d’autre ne le voit pour l’instant/)).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: "Je l’ai vu aussi" })).not.toBeInTheDocument();

    await ui.click(screen.getByRole("button", { name: /Ndokoti · Encombrants · Plastiques/ }));
    sheet = screen.getByRole("region", { name: "Dépôt sélectionné" });
    expect(within(sheet).getByText("Pris en charge")).toBeInTheDocument();
    expect(within(sheet).getByText("C’est votre signalement.")).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: "Je l’ai vu aussi" })).not.toBeInTheDocument();

    await ui.click(screen.getByRole("button", { name: /Makepe · Végétaux/ }));
    sheet = screen.getByRole("region", { name: "Dépôt sélectionné" });
    expect(within(sheet).getByText("Nettoyé")).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: "Je l’ai vu aussi" })).not.toBeInTheDocument();
  });

  it("centre la carte sur ma position, ou explique pourquoi elle ne bouge pas", async () => {
    mockApi();
    open();
    const ui = userEvent.setup();
    const button = await screen.findByRole("button", { name: "Centrer la carte sur ma position" });

    vi.mocked(locate).mockRejectedValueOnce("denied");
    await ui.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("La géolocalisation est bloquée.");

    // Paris : hors de la zone du pilote.
    vi.mocked(locate).mockResolvedValueOnce({ lat: 48.8566, lng: 2.3522, accuracy: 20 });
    await ui.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Vous êtes hors de Douala");
    expect(screen.getByRole("group", { name: /Carte de Douala/ })).toHaveAttribute("data-position", "non");

    vi.mocked(locate).mockResolvedValueOnce({ lat: 4.0525, lng: 9.6963, accuracy: 20 });
    await ui.click(button);
    await waitFor(() => expect(screen.getByRole("group", { name: /Carte de Douala/ })).toHaveAttribute("data-center", "4.0525,9.6963"));
    expect(screen.getByRole("group", { name: /Carte de Douala/ })).toHaveAttribute("data-position", "oui");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/, Douala$/);
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("Bonamoussadi");
  });

  it("propose de réessayer quand la carte ne répond pas", async () => {
    let attempts = 0;
    mockApi({ map: () => (attempts++ === 0 ? null : { reports, stats }) });
    open();
    const ui = userEvent.setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("La carte n’a pas pu être chargée.");
    // Le signalement reste possible sans la carte.
    expect(screen.getByRole("button", { name: "Signaler un dépôt" })).toBeInTheDocument();
    await ui.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("signalés")).toBeInTheDocument();
  });

  it("invite à signaler quand la carte est vide", async () => {
    mockApi({ map: () => ({ reports: [], stats: { reported: 0, cleaned: 0, quartiers: 0 } }), mine: [] });
    open();
    expect(await screen.findByRole("heading", { name: "Aucun dépôt signalé pour l’instant" })).toBeInTheDocument();
    // En français, zéro s'accorde au singulier.
    expect(screen.getByRole("group", { name: "Carte de Douala : 0 dépôt affiché" })).toBeInTheDocument();
  });

  it("ouvre le menu vers mes signalements et mon profil", async () => {
    mockApi();
    open();
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "Menu" }));
    const menu = await screen.findByRole("dialog", { name: "Bonjour Clarisse" });
    expect(within(menu).getByRole("link", { name: "Mes signalements" })).toHaveAttribute("href", "/signalements");
    expect(within(menu).getByRole("link", { name: "Mon profil" })).toHaveAttribute("href", "/profil");
    expect(within(menu).getByText("Les collectes arrivent")).toBeInTheDocument();
  });
});
