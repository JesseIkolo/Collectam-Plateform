import { describe, expect, it } from "vitest";
import { formatPhone, isValidPhone, toE164 } from "./phone";

describe("numéro de téléphone", () => {
  it("formate pendant la saisie et retire l'indicatif", () => {
    expect(formatPhone("699")).toBe("6 99");
    expect(formatPhone("+237 699123456")).toBe("6 99 12 34 56");
  });

  it("n'accepte que 9 chiffres commençant par 6", () => {
    expect(isValidPhone("6 99 12 34 56")).toBe(true);
    expect(isValidPhone("2 33 12 34 56")).toBe(false);
    expect(isValidPhone("6 99 12")).toBe(false);
  });

  it("produit le format international", () => {
    expect(toE164("6 99 12 34 56")).toBe("+237699123456");
  });
});
