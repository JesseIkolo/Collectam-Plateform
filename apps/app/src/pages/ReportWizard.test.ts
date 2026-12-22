import { describe, expect, it } from "vitest";
import { relative } from "./ReportWizard";

describe("relative", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  it("choisit l'unité adaptée à l'écart", () => {
    expect(relative("2026-12-03T11:40:00Z", now)).toEqual([-20, "minute"]);
    expect(relative("2026-12-03T10:00:00Z", now)).toEqual([-2, "hour"]);
    expect(relative("2026-12-01T12:00:00Z", now)).toEqual([-2, "day"]);
  });
});
