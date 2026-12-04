import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const css = readFileSync(`${root}style.css`, "utf8");

/**
 * «Todas las páginas»: las líneas verticales deben ser continuas, incluso en
 * las intersecciones. Con `border-collapse: separate` + `border-spacing` en
 * vertical, cada celda dibuja su borde y quedan huecos entre filas/secciones.
 */
describe("Todas las páginas: bordes de la tabla", () => {
  it("usa border-collapse: collapse en .all-pages-table", () => {
    expect(css).toMatch(/\.all-pages-table\s*\{[^}]*border-collapse:\s*collapse/m);
  });

  it("no separa filas con border-spacing vertical", () => {
    expect(css).not.toMatch(/border-spacing:\s*0(?:px)?\s+[1-9]/);
    expect(css).not.toMatch(/border-spacing:\s*[1-9]/);
  });

  it("no reintroduce border-collapse: separate en .all-pages-table", () => {
    expect(css).not.toMatch(/\.all-pages-table\s*\{[^}]*border-collapse:\s*separate/m);
  });
});
