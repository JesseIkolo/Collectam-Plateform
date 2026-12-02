import { afterEach, describe, expect, it, vi } from "vitest";
import { distanceKm, locate, nearestQuartier, QUARTIER_COORDS } from "./geo";
import { QUARTIERS } from "./waitlist";

describe("nearestQuartier", () => {
  it("renvoie le quartier dont le centre est le plus proche", () => {
    expect(nearestQuartier({ lat: 4.094, lng: 9.74 })).toBe("Bonamoussadi");
    expect(nearestQuartier({ lat: 4.0432, lng: 9.6862 })).toBe("Bonanjo");
    expect(nearestQuartier({ lat: 4.0436, lng: 9.7435 })).toBe("Ndokoti");
  });

  it("ne propose rien hors de Douala", () => {
    expect(nearestQuartier({ lat: 3.848, lng: 11.502 })).toBeNull(); // Yaoundé
    expect(nearestQuartier({ lat: 48.85, lng: 2.35 })).toBeNull();
  });
});

describe("distanceKm", () => {
  it("vaut environ 111 km pour un degré de latitude", () => {
    expect(distanceKm({ lat: 4, lng: 9.7 }, { lat: 5, lng: 9.7 })).toBeCloseTo(111.2, 0);
  });
});

describe("quartiers", () => {
  it("la liste proposée dans le formulaire est celle des quartiers localisés", () => {
    expect(QUARTIERS).toEqual(QUARTIER_COORDS.map((q) => q.name));
  });
});

describe("locate", () => {
  const stub = (error: { code: number; message: string }, permission: string | null) => {
    const calls: PositionOptions[] = [];
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition: (_ok: unknown, ko: (e: unknown) => void, options: PositionOptions) => { calls.push(options); ko(error); } },
      permissions: { query: () => (permission ? Promise.resolve({ state: permission }) : Promise.reject(new Error("non géré"))) },
    });
    return calls;
  };
  afterEach(() => vi.unstubAllGlobals());

  // Une extension peut renvoyer un simple objet, sans les constantes PERMISSION_DENIED et TIMEOUT.
  it("classe un refus même quand l'erreur est un simple objet, sans second essai", async () => {
    const calls = stub({ code: 1, message: "User denied Geolocation" }, "prompt");
    await expect(locate()).rejects.toBe("denied");
    expect(calls).toHaveLength(1);
  });

  it("signale un blocage extérieur quand le site est pourtant autorisé", async () => {
    stub({ code: 1, message: "User denied Geolocation" }, "granted");
    await expect(locate()).rejects.toBe("blocked");
  });

  it("réessaie en précision réduite quand la position est introuvable", async () => {
    const calls = stub({ code: 2, message: "Position unavailable" }, "granted");
    await expect(locate()).rejects.toBe("unavailable");
    expect(calls.map((c) => c.enableHighAccuracy)).toEqual([true, false]);
  });
});
