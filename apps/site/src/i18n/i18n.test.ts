import { describe, expect, it } from "vitest";
import en from "./en";
import es from "./es";
import fr from "./fr";

const flatten = (obj: Record<string, unknown>, prefix = ""): Record<string, string> =>
  Object.entries(obj).reduce<Record<string, string>>((acc, [key, value]) => {
    if (typeof value === "string") acc[prefix + key] = value;
    else Object.assign(acc, flatten(value as Record<string, unknown>, `${prefix}${key}.`));
    return acc;
  }, {});

const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");

describe("traductions", () => {
  const source = flatten(fr);
  it.each([["en", en], ["es", es]] as const)("%s reprend toutes les clés et les mêmes variables que le français", (_, messages) => {
    const target = flatten(messages);
    expect(Object.keys(target).sort()).toEqual(Object.keys(source).sort());
    for (const key of Object.keys(source)) {
      expect(target[key].trim(), key).not.toBe("");
      expect(placeholders(target[key]), key).toBe(placeholders(source[key]));
    }
  });
});
