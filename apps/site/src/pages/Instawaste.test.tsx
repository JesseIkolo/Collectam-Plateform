import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import Instawaste from "./Instawaste";

// La carte Leaflet n'a pas d'intérêt sous jsdom : on vérifie ce que la page lui confie.
vi.mock("@collectam/map", () => ({
  default: ({ markers, selectedId, label }: { markers: { id: string }[]; selectedId?: string | null; label: string }) => (
    <div role="img" aria-label={label} data-markers={markers.map((m) => m.id).join(",")} data-selected={selectedId ?? ""} />
  ),
}));

const recent = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
const reports = [
  { id: "a1", lat: 4.0434, lng: 9.7437, types: ["encombrants", "plastiques"], status: "assigne", quartier: "Ndokoti", createdAt: recent },
  { id: "b2", lat: 4.0525, lng: 9.6963, types: ["dangereux"], status: "valide", quartier: "Akwa", createdAt: recent },
  { id: "c3", lat: 4.0817, lng: 9.7545, types: ["vegetaux"], status: "nettoye", quartier: "Makepe", createdAt: recent },
];

function mockApi(map: unknown = { reports, stats: { reported: 3, cleaned: 1, quartiers: 3 } }) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = url.replace(/^.*\/api/, "");
    if (path === "/reports/map") return map ? Response.json(map) : new Response("{}", { status: 500 });
    if (path === "/reports/map/a1") return Response.json({ report: { ...reports[0], volume: "camion", place: "voie_publique", confirmations: 4 } });
    return new Response("{}", { status: 404 });
  }));
}

const open = (url = "/instawaste") => render(<MemoryRouter initialEntries={[url]}><Instawaste /></MemoryRouter>);

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.unstubAllGlobals());

describe("carte publique Instawaste", () => {
  it("affiche les chiffres, la légende et les dépôts, puis filtre par type", async () => {
    mockApi();
    open();
    const ui = userEvent.setup();
    expect(await screen.findByRole("img", { name: "Carte de Douala : 3 dépôts affichés" })).toHaveAttribute("data-markers", "a1,b2,c3");
    expect(screen.getByText("signalés").nextSibling).toHaveTextContent("3");
    expect(within(screen.getByRole("list", { name: "Légende des repères" })).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByRole("button", { name: /Akwa · Dangereux ou médicaux/ })).toHaveTextContent("Dangereux");

    await ui.click(screen.getByRole("radio", { name: "Végétaux" }));
    expect(screen.getByRole("img", { name: "Carte de Douala : 1 dépôt affiché" })).toHaveAttribute("data-markers", "c3");
    await ui.click(screen.getByRole("radio", { name: "Gravats et BTP" }));
    expect(screen.getByText("Aucun dépôt de ce type sur la carte.")).toBeInTheDocument();
  });

  it("ouvre la fiche d'un point, sans photo ni auteur, et la referme", async () => {
    mockApi();
    open();
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: /Ndokoti · Encombrants · Plastiques/ }));
    const sheet = await screen.findByRole("complementary", { name: "Fiche du signalement" });
    expect(await within(sheet).findByRole("heading", { name: "Encombrants · Plastiques" })).toHaveFocus();
    expect(within(sheet).getByText("Ndokoti · Un camion · Sur la voie publique")).toBeInTheDocument();
    expect(within(sheet).getByText("Signalé il y a 2 heures · 4 confirmations")).toBeInTheDocument();
    // Trois étapes franchies sur quatre pour un dépôt pris en charge.
    expect(within(sheet).getAllByText("(fait)")).toHaveLength(3);
    expect(within(sheet).queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Carte de Douala/ })).toHaveAttribute("data-selected", "a1");

    await ui.click(within(sheet).getByRole("button", { name: "Fermer la fiche" }));
    expect(screen.queryByRole("complementary", { name: "Fiche du signalement" })).not.toBeInTheDocument();
  });

  it("dit qu'un point partagé n'est plus sur la carte", async () => {
    mockApi();
    open("/instawaste?point=disparu");
    expect(await screen.findByText("Ce signalement n’est plus affiché sur la carte.")).toBeInTheDocument();
  });

  it("propose de réessayer quand la carte ne charge pas", async () => {
    mockApi(null);
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("La carte n’a pas pu être chargée.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
