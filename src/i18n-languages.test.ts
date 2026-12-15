import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { INTERFACE_LANGUAGE_OPTIONS, LANGUAGE_AUTO_LABEL } from "./i18n";
import { hindiBySpanish } from "./i18n-hi";
import { koreanBySpanish } from "./i18n-ko";

/** Claves del diccionario inglés, la fuente de la que se traducen todas. */
function englishKeys(): Set<string> {
  const source = readFileSync(
    fileURLToPath(new URL("./i18n.ts", import.meta.url)),
    "utf8"
  );
  const block = source.slice(
    source.indexOf("const englishBySpanish"),
    source.indexOf("const chineseBySpanish")
  );
  return new Set(
    [...block.matchAll(/^  ("(?:[^"\\]|\\.)*"):/gm)].map((match) => JSON.parse(match[1]) as string)
  );
}

describe("diccionarios de coreano e hindi", () => {
  it("cubren todas las claves del inglés y ninguna queda vacía", () => {
    const expected = englishKeys();
    expect(Object.keys(koreanBySpanish).sort()).toEqual([...expected].sort());
    expect(Object.keys(hindiBySpanish).sort()).toEqual([...expected].sort());
    for (const value of [
      ...Object.values(koreanBySpanish),
      ...Object.values(hindiBySpanish),
    ]) {
      expect(value.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("lista compartida de idiomas", () => {
  it("cubre los cinco idiomas con ids y etiquetas únicas", () => {
    const ids = INTERFACE_LANGUAGE_OPTIONS.map((option) => option.id);
    expect(ids).toEqual(["es", "en", "zh", "ko", "hi"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(INTERFACE_LANGUAGE_OPTIONS.map((option) => option.label)).size).toBe(ids.length);
    expect(LANGUAGE_AUTO_LABEL.length).toBeGreaterThan(0);
  });
});
