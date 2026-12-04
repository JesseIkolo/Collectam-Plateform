import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { locate } from "@collectam/geo";
import i18n from "../i18n";
import { AuthProvider } from "../lib/auth";
import Cleaned from "./Cleaned";
import Missions from "./Missions";
import Proof from "./Proof";
import Reports from "./Reports";

vi.mock("@collectam/geo", async (original) => ({ ...(await original<typeof import("@collectam/geo")>()), locate: vi.fn() }));
// jsdom ne sait pas décoder une image : la réduction est testée à part.
vi.mock("../lib/image", () => ({ compressPhoto: vi.fn(async (file: Blob) => file) }));

const collector = { id: "c9", name: "Ibrahim Tchakounté", firstName: "Ibrahim", phone: "+237677000001", role: "collector", profile: "collecteur", collectorVerified: true, quartier: "Ndokoti" };
const NDOKOTI = { lat: 4.0434, lng: 9.7437 };
const recent = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
const near = { id: "x1", ...NDOKOTI, types: ["encombrants", "plastiques"], volume: "camion", place: "voie_publique", quartier: "Ndokoti", status: "valide", confirmations: 2, createdAt: recent, distance: 22 };
const far = { id: "x2", lat: 4.0612, lng: 9.7437, types: ["vegetaux"], volume: "sacs", quartier: "Bonamoussadi", status: "valide", confirmations: 0, createdAt: recent, distance: 2340 };
const mission = (id: string, proof: unknown = null) => ({ ...near, id, status: "assigne", landmark: "Derrière la station-service", photos: ["/uploads/reports/avant.jpg"], assignedAt: recent, proof, distance: undefined });

type Reply = { status?: number; body: unknown };
interface Call { method: string; path: string; body: unknown }

/** Fausse API : une réponse par « MÉTHODE chemin » (sans la requête). Renvoie les appels reçus. */
function mockApi(routes: Record<string, Reply | (() => Reply)>, user: object = collector) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api/, "");
    const method = init?.method ?? "GET";
    const body = init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    if (path === "/auth/me") return Response.json({ user });
    const route = routes[`${method} ${path.split("?")[0]}`];
    const reply = typeof route === "function" ? route() : route;
    return reply ? new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { "Content-Type": "application/json" } }) : new Response("{}", { status: 404 });
  }));
  return calls;
}

const open = (path: string) => render(
  <AuthProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/accueil" element={<p>Écran d’accueil</p>} />
        <Route path="/missions" element={<Missions />} />
        <Route path="/missions/:id/preuve" element={<Proof />} />
        <Route path="/signalements" element={<Reports />} />
        <Route path="/signalements/:id" element={<Cleaned />} />
      </Routes>
    </MemoryRouter>
  </AuthProvider>,
);

beforeEach(async () => {
  await i18n.changeLanguage("fr");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:apres"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.mocked(locate).mockReset(); });

describe("missions du collecteur", () => {
  it("renvoie à l'accueil une personne qui n'est pas collecteur", async () => {
    const calls = mockApi({}, { ...collector, role: "user", profile: "menage" });
    open("/missions");
    expect(await screen.findByText("Écran d’accueil")).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/reports/missions"))).toBe(false);
  });

  it("explique qu'un dossier non validé n'ouvre pas les missions, sans demander la position", async () => {
    const calls = mockApi({}, { ...collector, collectorVerified: false });
    open("/missions");
    expect(await screen.findByText("Votre dossier n’est pas encore validé")).toBeInTheDocument();
    expect(locate).not.toHaveBeenCalled();
    expect(calls.some((c) => c.path.startsWith("/reports/missions"))).toBe(false);
  });

  it("classe les missions par distance et fait passer une mission acceptée dans les missions en cours", async () => {
    vi.mocked(locate).mockResolvedValue({ lat: 4.04361, lng: 9.74372, accuracy: 12 });
    const calls = mockApi({
      "GET /reports/missions": { body: { current: [], available: [near, far], max: 3 } },
      "POST /reports/x1/accept": { body: { mission: mission("x1") } },
    });
    open("/missions");
    const ui = userEvent.setup();

    const available = await screen.findByRole("region", { name: "Missions disponibles" });
    // La position part arrondie à 100 m environ.
    expect(calls.find((c) => c.path.startsWith("/reports/missions"))?.path).toBe("/reports/missions?lat=4.044&lng=9.744");
    const cards = within(available).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(cards).toEqual(["Ndokoti · Sur la voie publique", "Bonamoussadi"]);
    expect(within(available).getByText("À environ 100 m")).toBeInTheDocument();
    expect(within(available).getByText("À environ 2,3 km")).toBeInTheDocument();
    expect(within(available).getByText("Dépôt sauvage · encombrants, plastiques · un camion")).toBeInTheDocument();
    expect(screen.getByText("Le montant de la rémunération n’est pas encore défini.")).toBeInTheDocument();

    await ui.click(screen.getByRole("button", { name: "Accepter la mission : Ndokoti · Sur la voie publique" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Mission acceptée");
    const current = screen.getByRole("region", { name: "Mes missions en cours" });
    expect(within(current).getByRole("heading", { name: "Derrière la station-service" })).toBeInTheDocument();
    expect(within(current).getByRole("link", { name: "Envoyer la preuve de nettoyage" })).toHaveAttribute("href", "/missions/x1/preuve");
    expect(within(screen.getByRole("region", { name: "Missions disponibles" })).getAllByRole("heading", { level: 3 })).toHaveLength(1);
  });

  it("retire une mission refusée et annonce une mission déjà prise", async () => {
    vi.mocked(locate).mockRejectedValue("denied");
    const calls = mockApi({
      "GET /reports/missions": { body: { current: [], available: [{ ...near, distance: undefined }, { ...far, distance: undefined }], max: 3 } },
      "POST /reports/x1/decline": { body: { declined: true } },
      "POST /reports/x2/accept": { status: 409, body: { reason: "taken" } },
    });
    open("/missions");
    const ui = userEvent.setup();

    // Sans position : la liste s'affiche quand même, sans distance.
    expect(await screen.findByText("Position inconnue : les missions ne sont pas classées par distance.")).toBeInTheDocument();
    expect(calls.find((c) => c.path.startsWith("/reports/missions"))?.path).toBe("/reports/missions");
    expect(screen.queryByText(/À environ/)).not.toBeInTheDocument();

    await ui.click(screen.getByRole("button", { name: "Refuser la mission : Ndokoti · Sur la voie publique" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Ndokoti · Sur la voie publique" })).not.toBeInTheDocument());
    await ui.click(screen.getByRole("button", { name: "Accepter la mission : Bonamoussadi" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cette mission vient d’être prise par un autre collecteur.");
    expect(await screen.findByText("Aucune mission pour l’instant")).toBeInTheDocument();
  });

  it("montre où en est la preuve et laisse abandonner une mission", async () => {
    vi.mocked(locate).mockResolvedValue({ ...NDOKOTI, accuracy: 10 });
    const calls = mockApi({
      "GET /reports/missions": { body: { current: [mission("c1", { status: "pending", at: recent }), mission("c2", { status: "refused", reason: "Il reste des déchets sur la photo." })], available: [], max: 3 } },
      "POST /reports/c2/release": { body: { released: true } },
    });
    open("/missions");
    const ui = userEvent.setup();

    expect(await screen.findByText("Photo envoyée. L’équipe la vérifie avant de marquer le dépôt comme nettoyé.")).toBeInTheDocument();
    expect(screen.getByText("Photo refusée : Il reste des déchets sur la photo.")).toBeInTheDocument();
    // Une seule mission peut encore recevoir une photo ou être abandonnée : celle dont la preuve est refusée.
    expect(screen.getByRole("link", { name: "Reprendre la photo" })).toHaveAttribute("href", "/missions/c2/preuve");
    await ui.click(screen.getByRole("button", { name: "Je ne peux pas y aller" }));
    const sheet = await screen.findByRole("dialog", { name: "Abandonner cette mission ?" });
    await ui.click(within(sheet).getByRole("button", { name: "Abandonner la mission" }));
    expect(await screen.findByText("Mission abandonnée.")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.path === "/reports/c2/release")).toBe(true);
    expect(screen.queryByText(/Photo refusée/)).not.toBeInTheDocument();
  });
});

describe("preuve de nettoyage", () => {
  it("demande la photo et une position à 50 m au plus, puis envoie les deux", async () => {
    // Premier relevé : à plus d'un kilomètre. Second : sur place.
    vi.mocked(locate).mockResolvedValueOnce({ lat: 4.0534, lng: 9.7437, accuracy: 15 }).mockResolvedValue({ lat: 4.04345, lng: 9.7437, accuracy: 8 });
    const calls = mockApi({
      "GET /reports/missions": { body: { current: [mission("c1")], available: [], max: 3 } },
      "POST /reports/c1/proof": { status: 201, body: { mission: mission("c1", { status: "pending", at: recent }) } },
    });
    open("/missions/c1/preuve");
    const ui = userEvent.setup();

    expect(await screen.findByRole("img", { name: "Photo d’origine du dépôt" })).toHaveAttribute("src", "/uploads/reports/avant.jpg");
    expect(await screen.findByText(/Vous êtes à 1.?11\d m du dépôt\. Rapprochez-vous à 50 m au plus\./)).toBeInTheDocument();
    await ui.click(screen.getByRole("button", { name: "Valider le nettoyage" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Prenez d’abord la photo du lieu nettoyé.");

    await ui.upload(screen.getByTestId("proof-camera"), new File(["apres"], "apres.jpg", { type: "image/jpeg" }));
    expect(await screen.findByRole("img", { name: "Votre photo après nettoyage" })).toBeInTheDocument();
    await ui.click(screen.getByRole("button", { name: "Valider le nettoyage" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Votre position doit être vérifiée avant l’envoi.");
    expect(calls.some((c) => c.path === "/reports/c1/proof")).toBe(false);

    await ui.click(screen.getByRole("button", { name: "Revérifier ma position" }));
    expect(await screen.findByText("Position vérifiée · à 6 m du dépôt")).toBeInTheDocument();
    await ui.click(screen.getByRole("button", { name: "Valider le nettoyage" }));
    // Retour à la liste, qui annonce l'envoi.
    expect(await screen.findByText("Preuve envoyée. L’équipe la vérifie.")).toBeInTheDocument();
    const sent = calls.find((c) => c.path === "/reports/c1/proof")?.body as FormData;
    expect(JSON.parse(String(sent.get("data")))).toEqual({ lat: 4.04345, lng: 9.7437, accuracy: 8 });
    expect(sent.get("photo")).toBeInstanceOf(File);
  });

  it("revient à la liste si la mission n'attend pas de photo", async () => {
    vi.mocked(locate).mockResolvedValue({ ...NDOKOTI, accuracy: 10 });
    mockApi({ "GET /reports/missions": { body: { current: [mission("c1", { status: "pending", at: recent })], available: [], max: 3 } } });
    open("/missions/c1/preuve");
    expect(await screen.findByRole("heading", { name: "Missions" })).toBeInTheDocument();
  });
});

describe("dépôt nettoyé", () => {
  const cleaned = { id: "n1", ...NDOKOTI, quartier: "Ndokoti", photos: ["/uploads/reports/avant.jpg"], types: ["encombrants"], volume: "camion", status: "nettoye", confirmations: 1, createdAt: recent, cleaned: { photo: "/uploads/proofs/apres.jpg", at: "2026-12-03T12:00:00.000Z", by: "Ibrahim T." } };

  it("montre l'avant et l'après à l'auteur, et enregistre son avis", async () => {
    const calls = mockApi({
      "GET /reports/mine": { body: { reports: [cleaned] } },
      "GET /reports/n1": { body: { report: cleaned } },
      "POST /reports/n1/feedback": { body: { report: { ...cleaned, feedback: { complete: false } } } },
    }, { ...collector, role: "user", profile: "menage" });
    open("/signalements");
    const ui = userEvent.setup();

    await ui.click(await screen.findByRole("link", { name: "Voir l’avant / après" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Ndokoti · encombrants" })).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "Le dépôt avant le nettoyage" })).toHaveAttribute("src", "/uploads/reports/avant.jpg");
    expect(screen.getByRole("img", { name: "Le lieu après le nettoyage" })).toHaveAttribute("src", "/uploads/proofs/apres.jpg");
    expect(screen.getByText(/^Ibrahim T\. a nettoyé ce dépôt le 3 décembre 2026 à \d\d:00\. Merci d’avoir signalé !$/)).toBeInTheDocument();

    const question = screen.getByRole("radiogroup", { name: "Le nettoyage est-il complet ?" });
    await ui.click(within(question).getByRole("radio", { name: "Pas complètement" }));
    expect(await screen.findByText("Merci. L’équipe va revérifier ce dépôt.")).toBeInTheDocument();
    expect(within(question).getByRole("radio", { name: "Pas complètement" })).toBeChecked();
    expect(calls.find((c) => c.path === "/reports/n1/feedback")?.body).toEqual({ complete: false });
  });

  it("revient à mes signalements si le dépôt n'est pas nettoyé", async () => {
    mockApi({
      "GET /reports/mine": { body: { reports: [] } },
      "GET /reports/n1": { body: { report: { ...cleaned, status: "assigne", cleaned: undefined } } },
    }, { ...collector, role: "user", profile: "menage" });
    open("/signalements/n1");
    expect(await screen.findByText("Aucun signalement pour l’instant")).toBeInTheDocument();
  });
});
