import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const css = readFileSync(`${root}style.css`, "utf8");
const allPagesView = readFileSync(`${root}views/all-pages-view.ts`, "utf8");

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

  it("la celda de acciones sigue siendo una celda de tabla", () => {
    // `display:flex` en un <td> lo saca del layout de tabla y se solapa con
    // las columnas vecinas; el flex vive en un envoltorio interior.
    expect(css).not.toMatch(/\.all-pages-actions-cell[^{]*\{[^}]*display:\s*flex/m);
    expect(css).toMatch(/\.all-pages-table \.all-pages-actions\s*\{[^}]*display:\s*inline-flex/m);
    expect(css).toMatch(/\.all-pages-table \.all-pages-actions-cell\s*\{[^}]*text-align:\s*right/m);
    expect(allPagesView).toMatch(/actionsCell\.className = "all-pages-actions-cell"/);
    expect(allPagesView).toMatch(/actionsWrap\.className = "all-pages-actions"/);
    expect(allPagesView).toMatch(/actionsCell\.appendChild\(actionsWrap\)/);
  });

  it("Acciones y «+» no quedan fijas sobre las demás columnas", () => {
    expect(css).not.toMatch(
      /\.all-pages-table[^{]*\[data-col="actions"\][^{]*\{[^}]*position:\s*sticky/m
    );
    expect(css).not.toMatch(
      /\.all-pages-table[^{]*\[data-col="add-column"\][^{]*\{[^}]*position:\s*sticky/m
    );
  });

  it("la paginación no duplica la línea final y sus botones usan PNB", () => {
    expect(css).toMatch(/#all-pages-pagination\s*\{[^}]*border-top:\s*0/m);
    expect(css).toMatch(/#all-pages-pagination \.btn-pagination\s*\{[^}]*border:\s*0/m);
    expect(css).toMatch(/#all-pages-pagination \.btn-pagination\s*\{[^}]*var\(--pnb-fill\)/m);
  });
});
