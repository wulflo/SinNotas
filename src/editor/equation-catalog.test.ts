import { describe, expect, it } from "vitest";
import katex from "katex";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { EQUATION_CATALOG, allEquationEntries } from "./equation-catalog";

/** Sustituye los huecos `#n` por una expresión válida para compilar. */
const withDummySlots = (latex: string): string => latex.replace(/#\d+/g, "x");

describe("equation-catalog", () => {
  it("todas las entradas compilan con KaTeX", () => {
    for (const entry of allEquationEntries()) {
      expect(
        () =>
          katex.renderToString(withDummySlots(entry.latex), {
            throwOnError: true,
            strict: "error",
            trust: false,
          }),
        `${entry.name}: ${entry.latex}`
      ).not.toThrow();
    }
  });

  it("hay categorías con entradas y nombres únicos por categoría", () => {
    expect(EQUATION_CATALOG.length).toBeGreaterThan(6);
    for (const category of EQUATION_CATALOG) {
      expect(category.entries.length, category.name).toBeGreaterThan(0);
      const names = category.entries.map((entry) => entry.name);
      expect(names.every(Boolean)).toBe(true);
      // El mismo símbolo puede repetirse en categorías distintas (p. ej. ∫),
      // pero no dos botones con el mismo nombre dentro de una categoría.
      expect(new Set(names).size, category.name).toBe(names.length);
    }
  });

  it("los huecos de cada plantilla están numerados de forma consecutiva", () => {
    for (const entry of allEquationEntries()) {
      const numbers = [...new Set([...entry.latex.matchAll(/#(\d+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
      numbers.forEach((value, index) => expect(value, entry.name).toBe(index + 1));
    }
  });

  it("cada nombre del catálogo está en los diccionarios en inglés y chino", () => {
    const i18n = readFileSync(
      fileURLToPath(new URL("../i18n.ts", import.meta.url)),
      "utf8"
    );
    for (const category of EQUATION_CATALOG) {
      const names = [category.name, ...category.entries.map((entry) => entry.name)];
      for (const name of names) {
        // Una entrada por diccionario (en y zh); la clave es el texto español.
        const occurrences = i18n.split(`"${name}":`).length - 1;
        expect(occurrences, name).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
