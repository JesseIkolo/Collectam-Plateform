import { describe, expect, it } from "vitest";
import { ago, filterByType, kindOf, stepsDone, type MapReport } from "./reports";

const report = (over: Partial<MapReport>): MapReport => ({ id: "r1", lat: 4.04, lng: 9.74, types: ["plastiques"], status: "valide", createdAt: "2027-01-20T08:00:00Z", ...over });

describe("carte Instawaste", () => {
  it("le danger prime sur le statut, sauf une fois le dépôt nettoyé", () => {
    expect(kindOf(report({}))).toBe("reported");
    expect(kindOf(report({ status: "assigne" }))).toBe("assigned");
    expect(kindOf(report({ status: "assigne", types: ["dangereux", "plastiques"] }))).toBe("danger");
    expect(kindOf(report({ status: "nettoye", types: ["dangereux"] }))).toBe("cleaned");
  });

  it("filtre par type, un dépôt pouvant en avoir plusieurs", () => {
    const all = [report({ id: "a", types: ["plastiques", "gravats"] }), report({ id: "b", types: ["vegetaux"] })];
    expect(filterByType(all, "all")).toHaveLength(2);
    expect(filterByType(all, "gravats").map((r) => r.id)).toEqual(["a"]);
    expect(filterByType(all, "dangereux")).toEqual([]);
  });

  it("compte les étapes franchies", () => {
    expect([stepsDone("valide"), stepsDone("assigne"), stepsDone("nettoye")]).toEqual([2, 3, 4]);
  });

  it("donne l'ancienneté dans la langue de la page", () => {
    const now = new Date("2027-01-20T10:00:00Z").getTime();
    expect(ago("2027-01-20T09:48:00Z", "fr", now)).toBe("il y a 12 minutes");
    expect(ago("2027-01-20T08:00:00Z", "en", now)).toBe("2 hours ago");
    expect(ago("2027-01-17T10:00:00Z", "es", now)).toBe("hace 3 días");
    // Jamais « il y a 0 minute ».
    expect(ago("2027-01-20T10:00:00Z", "fr", now)).toBe("il y a 1 minute");
  });
});
