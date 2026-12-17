import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const css = readFileSync(`${root}style.css`, "utf8");

/**
 * «Todas las páginas»: el texto de la tabla usa el tamaño predeterminado del
 * sistema; solo las píldoras de etiquetas/enlaces (y el «+») bajan al 80 %.
 */
describe("Todas las páginas: tipografía de la tabla", () => {
  it("celdas y encabezados usan el tamaño del listado de Recientes", () => {
    const rule =
      css.match(/#app \.all-pages-table :is\(th, td\),[\s\S]*?\}/)?.[0] ?? "";
    expect(rule).toContain("font-size: calc(13px * var(--ls-font-scale, 1))");
    expect(rule).not.toContain("0.85rem");
  });

  it("etiquetas, entrantes/salientes y el «+» quedan al 80 %", () => {
    const rule =
      css.match(/#app \.all-pages-table \.all-pages-tag-chip,[\s\S]*?\}/)?.[0] ?? "";
    expect(rule).toContain(".all-pages-link-chip");
    expect(rule).toContain(".all-pages-list-toggle");
    expect(rule).toContain("font-size: 0.8em");
  });
});
