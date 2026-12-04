import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import i18n from "../i18n";

vi.mock("@collectam/map", () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));

const manager = { id: "u1", name: "Flore Ngo", firstName: "Flore", phone: "+237699123456", role: "manager" };
const recent = new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString();
const photo = { at: recent };
const dossier = (over: Record<string, unknown> = {}) => ({
  id: "665f00000000000000a1b2c3", status: "envoye",
  documents: { idFront: photo, idBack: photo, portrait: photo, vehicle: photo },
  vehicleType: "tricycle", momo: { operator: "mtn", number: "+237677000001", holder: "herve NKOTTO" },
  submittedAt: recent,
  collector: { name: "Hervé Nkotto", phone: "+237677000001", phoneVerified: true, quartier: "Bonabéri", createdAt: "2026-11-03T08:00:00.000Z" },
  ...over,
});
const second = dossier({ id: "665f00000000000000d4e5f6", vehicleType: "camion", momo: { operator: "orange", number: "+237690000002", holder: "Société Etoga Services" }, collector: { name: "Grâce Mbappè", phone: "+237655000003", phoneVerified: false, quartier: "Deïdo", createdAt: "2026-11-20T08:00:00.000Z" } });

function mockApi({ user = manager as object, queue = [dossier(), second], waiting = [] as unknown[] } = {}) {
  const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api/, "");
    const method = init?.method ?? "GET";
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (path === "/auth/me") return json({ user });
    const counts = { envoye: queue.length, a_completer: waiting.length, valide: 5, rejete: 1 };
    if (path.startsWith("/dossiers?status=")) return json({ dossiers: path.endsWith("=envoye") ? queue : path.endsWith("=a_completer") ? waiting : [], counts });
    if (method === "GET" && /^\/dossiers\/[0-9a-f]+\/documents\//.test(path)) return new Response(new Blob(["image"], { type: "image/jpeg" }));
    if (method === "PATCH") return json({ dossier: { id: "x", status: "valide" } });
    return json({ message: "inconnu" }, 404);
  }));
  return calls;
}

beforeEach(async () => {
  window.history.pushState({}, "", "/collecteurs");
  await i18n.changeLanguage("fr");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:piece"), revokeObjectURL: vi.fn() }));
});
afterEach(() => vi.unstubAllGlobals());

describe("dossiers collecteur", () => {
  it("montre la file et le premier dossier, avec ses pièces lues par la route privée", async () => {
    const calls = mockApi();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Dossiers collecteur" })).toBeInTheDocument();
    expect(await screen.findByRole("radio", { name: "À vérifier · 2" })).toBeChecked();
    expect(screen.getByRole("link", { name: "Dossiers collecteur" })).toHaveAttribute("aria-current", "page");

    const queue = screen.getByRole("region", { name: "File des dossiers" });
    expect(within(queue).getAllByRole("listitem")).toHaveLength(2);
    expect(within(queue).getByRole("button", { name: /Grâce Mbappè/ })).toHaveTextContent("Deïdo · Camion · envoyé il y a 20 heures");

    const detail = screen.getByRole("region", { name: "Dossier sélectionné" });
    expect(within(detail).getByRole("heading", { name: "Hervé Nkotto" })).toBeInTheDocument();
    expect(await within(detail).findAllByRole("img")).toHaveLength(4);
    expect(within(detail).getByRole("button", { name: "Agrandir : Pièce d’identité · recto" })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith("/dossiers/665f00000000000000a1b2c3/documents/")).map((c) => c.path.split("/").pop()).sort()).toEqual(["idBack", "idFront", "portrait", "vehicle"]);
    expect(within(detail).getByText("+237 6 77 00 00 01")).toBeInTheDocument();
    expect(within(detail).getByText("MTN MoMo · +237 6 77 00 00 01")).toBeInTheDocument();

    // Le nom du titulaire est comparé sans tenir compte des accents ni des majuscules.
    const checks = within(detail).getAllByRole("listitem").filter((li) => /OK|À voir/.test(li.textContent ?? ""));
    expect(checks.map((li) => li.textContent)).toEqual([
      "OKNuméro de téléphone confirmé par code",
      "OKTitulaire Mobile Money identique au nom du compte",
      "OKNuméro Mobile Money identique au numéro du compte",
    ]);
  });

  it("signale les écarts à regarder sur un dossier", async () => {
    mockApi({ queue: [second] });
    render(<App />);
    const detail = await screen.findByRole("region", { name: "Dossier sélectionné" });
    expect(within(detail).getByRole("heading", { name: "Grâce Mbappè" })).toBeInTheDocument();
    const checks = within(detail).getAllByRole("listitem").filter((li) => /OK|À voir/.test(li.textContent ?? ""));
    expect(checks.map((li) => li.textContent?.startsWith("À voir"))).toEqual([true, true, true]);
  });

  it("valide un dossier, qui quitte la file, puis passe au suivant", async () => {
    const calls = mockApi();
    render(<App />);
    const ui = userEvent.setup();
    const detail = await screen.findByRole("region", { name: "Dossier sélectionné" });

    await ui.click(within(detail).getByRole("button", { name: "Enregistrer la décision" }));
    expect(within(detail).getByRole("alert")).toHaveTextContent("Choisissez une décision.");
    await ui.click(within(detail).getByRole("radio", { name: "Approuver" }));
    await ui.click(within(detail).getByRole("button", { name: "Enregistrer la décision" }));

    expect(await screen.findByText("Dossier validé : le collecteur peut recevoir des missions.")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")).toMatchObject({ path: "/dossiers/665f00000000000000a1b2c3", body: { decision: "approve" } });
    expect(screen.getByRole("radio", { name: "À vérifier · 1" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Validés · 6" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Dossier sélectionné" })).getByRole("heading", { name: "Grâce Mbappè" })).toBeInTheDocument();
  });

  it("demande une correction avec les photos à refaire et un message", async () => {
    const calls = mockApi();
    render(<App />);
    const ui = userEvent.setup();
    const detail = await screen.findByRole("region", { name: "Dossier sélectionné" });

    await ui.click(within(detail).getByRole("radio", { name: "Demander une correction" }));
    await ui.click(within(detail).getByRole("button", { name: "Enregistrer la décision" }));
    expect(within(detail).getByRole("alert")).toHaveTextContent("Écrivez au collecteur ce qu’il doit corriger.");
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);

    await ui.click(within(detail).getByRole("checkbox", { name: "Véhicule" }));
    await ui.type(within(detail).getByLabelText("Message au collecteur"), "Envoyez une photo nette de la plaque.");
    await ui.click(within(detail).getByRole("button", { name: "Enregistrer la décision" }));

    expect(await screen.findByText("Correction demandée au collecteur.")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ decision: "request", message: "Envoyez une photo nette de la plaque.", documents: ["vehicle"] });
    expect(screen.getByRole("radio", { name: "En attente du collecteur · 1" })).toBeInTheDocument();
  });

  it("rejette un dossier avec un motif rédigé pour le collecteur", async () => {
    const calls = mockApi();
    render(<App />);
    const ui = userEvent.setup();
    const detail = await screen.findByRole("region", { name: "Dossier sélectionné" });

    await ui.click(within(detail).getByRole("radio", { name: "Rejeter avec motif" }));
    await ui.click(within(detail).getByRole("button", { name: "Enregistrer la décision" }));
    expect(within(detail).getByRole("alert")).toHaveTextContent("Choisissez un motif.");
    await ui.click(within(detail).getByRole("radio", { name: "Identité" }));
    expect(within(detail).getByText("La pièce d’identité ne correspond pas au titulaire du compte.")).toBeInTheDocument();
    await ui.click(within(detail).getByRole("button", { name: "Enregistrer la décision" }));

    expect(await screen.findByText("Dossier rejeté.")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ decision: "reject", message: "La pièce d’identité ne correspond pas au titulaire du compte." });
  });

  it("n'offre aucune décision sur un dossier renvoyé au collecteur, et rappelle le message", async () => {
    mockApi({ waiting: [dossier({ status: "a_completer", message: "Envoyez une photo nette de la plaque.", reviewedAt: recent, documents: { idFront: photo, idBack: photo, portrait: photo, vehicle: { at: recent, redo: true } } })] });
    render(<App />);
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("radio", { name: "En attente du collecteur · 1" }));
    const detail = await screen.findByRole("region", { name: "Dossier sélectionné" });
    expect(within(detail).getByText("Envoyez une photo nette de la plaque.")).toBeInTheDocument();
    expect(await within(detail).findByText("À refaire")).toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Enregistrer la décision" })).not.toBeInTheDocument();
  });

  it("dit que la décision n'a pas été enregistrée quand l'API échoue", async () => {
    mockApi();
    render(<App />);
    const ui = userEvent.setup();
    const detail = await screen.findByRole("region", { name: "Dossier sélectionné" });
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (init?.method === "PATCH" ? new Response(JSON.stringify({ reason: "not_pending" }), { status: 409, headers: { "Content-Type": "application/json" } }) : real(url, init))));
    await ui.click(within(detail).getByRole("radio", { name: "Approuver" }));
    await ui.click(within(detail).getByRole("button", { name: "Enregistrer la décision" }));
    expect(await within(detail).findByRole("alert")).toHaveTextContent("La décision n’a pas été enregistrée.");
    expect(screen.getByRole("radio", { name: "À vérifier · 2" })).toBeInTheDocument();
  });

  it("renvoie un compte qui n'est pas de l'équipe à son tableau de bord", async () => {
    const calls = mockApi({ user: { ...manager, role: "user", profile: "entreprise" } });
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(calls.some((c) => c.path.startsWith("/dossiers"))).toBe(false);
  });
});
