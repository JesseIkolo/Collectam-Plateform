import { describe, expect, it } from "vitest";
import { QUARTIER_COORDS } from "@collectam/geo";
import { QUARTIERS } from "./waitlist";

describe("quartiers", () => {
  it("la liste proposée dans le formulaire est celle des quartiers localisés", () => {
    expect(QUARTIERS).toEqual(QUARTIER_COORDS.map((q) => q.name));
  });
});
