import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { AuthProvider } from "../lib/auth";
import Dossier from "./Dossier";

// jsdom ne sait pas décoder une image : la réduction est testée à part.
vi.mock("../lib/image", () => ({ compressPhoto: vi.fn(async (file: Blob) => file), DOCUMENT_PHOTO: {} }));

const collector = { id: "c9", name: "Hervé Nkotto", firstName: "Hervé", phone: "+237677000001", role: "collector", profile: "collecteur", collectorVerified: false, quartier: "Bonabéri" };
const at = "2026-12-03T09:24:00.000Z";
const photo = { at };
const momo = { operator: "mtn", number: "+237677000001", holder: "Hervé Nkotto" };
const empty = { status: "brouillon", documents: { idFront: null, idBack: null, portrait: null, vehicle: null }, vehicleType: null, momo: null, missing: ["idFront", "idBack", "portrait", "vehicle", "vehicleType", "momo"] };
const complete = { status: "brouillon", documents: { idFront: photo, idBack: photo, portrait: photo, vehicle: photo }, vehicleType: "tricycle", momo, missing: [] };

type Reply = { status?: number; body: unknown } | "network";
interface Call { method: string; path: string; body: unknown }

/** Fausse API : une réponse par « MÉTHODE chemin », ou une suite de réponses. Les photos déposées sont servies en image. */
function mockApi(routes: Record<string, Reply | Reply[]>, user: object = collector) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api/, "");
    const method = init?.method ?? "GET";
    const body = init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    if (path === "/auth/me") return Response.json({ user });
    if (method === "GET" && path.startsWith("/dossiers/mine/documents/")) return new Response(new Blob(["image"], { type: "image/jpeg" }));
    const route = routes[`${method} ${path}`];
    const reply = Array.isArray(route) ? route.shift() : route;
    if (reply === "network") throw new TypeError("Failed to fetch");
    return reply ? new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { "Content-Type": "application/json" } }) : new Response("{}", { status: 404 });
  }));
  return calls;
}

const open = () => render(
  <AuthProvider>
    <MemoryRouter initialEntries={["/dossier"]}>
      <Routes>
        <Route path="/accueil" element={<p>Écran d’accueil</p>} />
        <Route path="/missions" element={<p>Écran des missions</p>} />
        <Route path="/dossier" element={<Dossier />} />
      </Routes>
    </MemoryRouter>
  </AuthProvider>,
);
const tile = (name: RegExp) => screen.findByRole("button", { name });
const jpeg = () => new File(["photo"], "photo.jpg", { type: "image/jpeg" });

beforeEach(async () => {
  await i18n.changeLanguage("fr");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:piece"), revokeObjectURL: vi.fn() }));
});
afterEach(() => vi.unstubAllGlobals());

describe("dossier collecteur", () => {
  it("renvoie à l'accueil une personne qui n'est pas collecteur", async () => {
    const calls = mockApi({}, { ...collector, role: "user", profile: "menage" });
    open();
    expect(await screen.findByText("Écran d’accueil")).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/dossiers"))).toBe(false);
  });

  it("montre les quatre éléments et bloque l'envoi tant qu'il en manque", async () => {
    mockApi({ "GET /dossiers/mine": { body: { dossier: { ...complete, documents: { ...complete.documents, vehicle: null }, vehicleType: null, missing: ["vehicle", "vehicleType"] } } } });
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Vos documents" })).toBeInTheDocument();
    expect(await tile(/Pièce d’identité/)).toHaveTextContent("Ajoutée");
    expect(await tile(/Photo de profil/)).toHaveTextContent("Ajoutée");
    expect(await tile(/Véhicule/)).toHaveTextContent("À compléter");
    expect(await tile(/Compte Mobile Money/)).toHaveTextContent("Renseigné");
    expect(screen.getByText("Il manque : le véhicule.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer pour vérification" })).toBeDisabled();
  });

  it("dépose chaque photo dès qu'elle est prise", async () => {
    const calls = mockApi({
      "GET /dossiers/mine": { body: { dossier: empty } },
      "POST /dossiers/mine/documents/idFront": { status: 201, body: { dossier: { ...empty, documents: { ...empty.documents, idFront: photo } } } },
    });
    open();
    const ui = userEvent.setup();
    await ui.click(await tile(/Pièce d’identité/));
    const sheet = await screen.findByRole("dialog", { name: "Pièce d’identité" });
    await ui.upload(within(sheet).getByTestId("dossier-idFront"), jpeg());

    expect(await within(sheet).findByText("Enregistrée")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Reprendre la photo : Recto" })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Prendre la photo : Verso" })).toBeInTheDocument();
    const sent = calls.find((c) => c.method === "POST" && c.path === "/dossiers/mine/documents/idFront");
    expect((sent?.body as FormData).get("photo")).toBeInstanceOf(File);
    // La photo qu'on vient de prendre n'est pas relue sur le serveur.
    expect(calls.some((c) => c.method === "GET" && c.path.startsWith("/dossiers/mine/documents/"))).toBe(false);
  });

  it("garde la photo quand le réseau manque et la renvoie à son retour", async () => {
    const calls = mockApi({
      "GET /dossiers/mine": { body: { dossier: empty } },
      "POST /dossiers/mine/documents/portrait": ["network", { status: 201, body: { dossier: { ...empty, documents: { ...empty.documents, portrait: photo } } } }],
    });
    open();
    const ui = userEvent.setup();
    await ui.click(await tile(/Photo de profil/));
    const sheet = await screen.findByRole("dialog", { name: "Photo de profil" });
    await ui.upload(within(sheet).getByTestId("dossier-portrait"), jpeg());
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Pas de réseau. La photo est gardée");

    window.dispatchEvent(new Event("online"));
    expect(await within(sheet).findByText("Enregistrée")).toBeInTheDocument();
    expect(within(sheet).queryByRole("alert")).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/dossiers/mine/documents/portrait")).toHaveLength(2);
  });

  it("enregistre le véhicule et le compte Mobile Money", async () => {
    const calls = mockApi({
      "GET /dossiers/mine": { body: { dossier: empty } },
      "PATCH /dossiers/mine": [{ body: { dossier: { ...empty, vehicleType: "tricycle" } } }, { body: { dossier: { ...empty, vehicleType: "tricycle", momo: { ...momo, operator: "orange" } } } }],
    });
    open();
    const ui = userEvent.setup();
    await ui.click(await tile(/Véhicule/));
    await ui.click(await screen.findByRole("radio", { name: "Tricycle" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ vehicleType: "tricycle" }));
    await ui.click(screen.getByRole("button", { name: "Terminé" }));

    await ui.click(await tile(/Compte Mobile Money/));
    const sheet = await screen.findByRole("dialog", { name: "Compte Mobile Money" });
    // Le numéro et le nom du compte Collectam sont proposés.
    expect(within(sheet).getByLabelText("Numéro Mobile Money")).toHaveValue("6 77 00 00 01");
    expect(within(sheet).getByLabelText("Nom du titulaire")).toHaveValue("Hervé Nkotto");
    await ui.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    expect(within(sheet).getByRole("alert")).toHaveTextContent("Choisissez votre opérateur.");

    await ui.click(within(sheet).getByRole("radio", { name: "Orange Money" }));
    await ui.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    expect(await tile(/Compte Mobile Money/)).toHaveTextContent("Renseigné");
    expect(calls.filter((c) => c.method === "PATCH")[1]?.body).toEqual({ momo: { operator: "orange", number: "+237677000001", holder: "Hervé Nkotto" } });
  });

  it("envoie un dossier complet et affiche le suivi", async () => {
    const calls = mockApi({
      "GET /dossiers/mine": { body: { dossier: complete } },
      "POST /dossiers/mine/submit": { body: { dossier: { ...complete, status: "envoye", submittedAt: at } } },
    });
    open();
    const ui = userEvent.setup();
    const send = await screen.findByRole("button", { name: "Envoyer pour vérification" });
    expect(send).toBeEnabled();
    expect(screen.queryByText(/Il manque/)).not.toBeInTheDocument();
    await ui.click(send);

    expect(await screen.findByRole("heading", { level: 1, name: "Dossier envoyé" })).toBeInTheDocument();
    expect(screen.getByText("Nous vérifions vos documents sous 48 h. Vous serez prévenu par WhatsApp.")).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveTextContent("Fait");
    expect(steps[1]).toHaveTextContent("En cours");
    expect(steps[2]).toHaveTextContent("À venir");
    expect(calls.some((c) => c.method === "POST" && c.path === "/dossiers/mine/submit")).toBe(true);
  });

  it("montre la correction demandée par l'équipe et la photo à refaire", async () => {
    const calls = mockApi({ "GET /dossiers/mine": { body: { dossier: { ...complete, status: "a_completer", message: "Envoyez une photo nette de la plaque.", documents: { ...complete.documents, vehicle: { at, redo: true } }, missing: ["vehicle"] } } } });
    open();
    const ui = userEvent.setup();
    expect(await screen.findByText("Envoyez une photo nette de la plaque.")).toBeInTheDocument();
    expect(await tile(/Véhicule/)).toHaveTextContent("À refaire");
    expect(screen.getByRole("button", { name: "Envoyer pour vérification" })).toBeDisabled();

    await ui.click(await tile(/Véhicule/));
    const sheet = await screen.findByRole("dialog", { name: "Véhicule" });
    expect(within(sheet).getByText("L’équipe demande de refaire cette photo.")).toBeInTheDocument();
    expect(within(sheet).getByRole("radio", { name: "Tricycle" })).toBeChecked();
    // La photo déjà déposée se relit par la route privée, avec la session.
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === "/dossiers/mine/documents/vehicle")).toBe(true));
  });

  it("ouvre les missions quand le dossier est validé", async () => {
    const calls = mockApi({ "GET /dossiers/mine": { body: { dossier: { ...complete, status: "valide" } } } });
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Dossier validé" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir les missions" })).toHaveAttribute("href", "/missions");
    // La session est relue : elle apprend que le dossier est validé.
    await waitFor(() => expect(calls.filter((c) => c.path === "/auth/me").length).toBeGreaterThan(1));
  });

  it("affiche le motif d'un dossier non retenu", async () => {
    mockApi({ "GET /dossiers/mine": { body: { dossier: { ...complete, status: "rejete", message: "La pièce d’identité ne correspond pas au titulaire du compte." } } } });
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Dossier non retenu" })).toBeInTheDocument();
    expect(screen.getByText("La pièce d’identité ne correspond pas au titulaire du compte.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Envoyer pour vérification" })).not.toBeInTheDocument();
  });
});
