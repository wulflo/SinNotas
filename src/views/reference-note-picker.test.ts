import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import { referencePageMatches } from "./reference-note-picker";

function page(title: string, path = `pages/${title}.md`): PageData {
  return { id: `p-${title}`, title, path, blocks: [] };
}

const pages = [
  page("Diario 28 nov 2026"),
  page("Rust Core", "notas/Rust Core.md"),
  page("Tarjetas de repaso", "notas/Tarjetas de repaso.md"),
];

const displayTitle = (entry: PageData): string =>
  entry.title.startsWith("Diario") ? `28 nov 2026` : entry.title;

describe("referencePageMatches", () => {
  it("sin consulta devuelve todas", () => {
    expect(referencePageMatches("", pages, displayTitle)).toHaveLength(3);
  });

  it("exige todos los tokens (AND)", () => {
    expect(referencePageMatches("rust", pages, displayTitle).map((p) => p.title)).toEqual([
      "Rust Core",
    ]);
    expect(referencePageMatches("repaso tarjetas", pages, displayTitle).map((p) => p.title)).toEqual([
      "Tarjetas de repaso",
    ]);
    expect(referencePageMatches("rust repaso", pages, displayTitle)).toEqual([]);
  });

  it("ignora mayúsculas y acentos", () => {
    expect(referencePageMatches("TARJETAS", pages, displayTitle)).toHaveLength(1);
    expect(referencePageMatches("diarios", pages, displayTitle)).toHaveLength(0);
  });

  it("busca también en el título visible y en la ruta", () => {
    expect(referencePageMatches("28 nov", pages, displayTitle).map((p) => p.title)).toEqual([
      "Diario 28 nov 2026",
    ]);
    expect(referencePageMatches("notas/", pages, displayTitle)).toHaveLength(2);
  });
});
