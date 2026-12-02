import { describe, expect, it } from "vitest";
import { emptyWaitlistValues, formatPhone, nationalDigits, validateWaitlist } from "./waitlist";

const valid = { ...emptyWaitlistValues, name: "Mireille Nkotto", phone: "6 99 12 34 56", quartier: "Bonamoussadi", consent: true };

describe("numéro de téléphone", () => {
  it("retire l'indicatif, quel que soit le format", () => {
    expect(nationalDigits("+237 699 12 34 56")).toBe("699123456");
    expect(nationalDigits("00237699123456")).toBe("699123456");
    expect(nationalDigits("6 99 12 34 56")).toBe("699123456");
  });

  it("formate pendant la saisie", () => {
    expect(formatPhone("699")).toBe("6 99");
    expect(formatPhone("699123456789")).toBe("6 99 12 34 56");
  });
});

describe("validateWaitlist", () => {
  it("accepte une inscription complète", () => {
    expect(validateWaitlist(valid)).toEqual({});
  });

  it("signale chaque champ obligatoire manquant", () => {
    expect(Object.keys(validateWaitlist(emptyWaitlistValues)).sort()).toEqual(["consent", "name", "phone", "quartier"]);
  });

  it("refuse un numéro qui ne commence pas par 6 ou n'a pas 9 chiffres", () => {
    expect(validateWaitlist({ ...valid, phone: "2 33 12 34 56" }).phone).toBeDefined();
    expect(validateWaitlist({ ...valid, phone: "6 99 12" }).phone).toBeDefined();
  });

  it("ne vérifie l'e-mail que s'il est renseigné", () => {
    expect(validateWaitlist({ ...valid, email: "" }).email).toBeUndefined();
    expect(validateWaitlist({ ...valid, email: "mireille@" }).email).toBeDefined();
  });
});
