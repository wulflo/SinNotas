import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");

describe("Menúes contextuales de Desktop", () => {
  it("usan el token --ls-border-color también en la capa de tema", () => {
    expect(css).toMatch(/\.custom-context-menu\s*\{[^}]*border:\s*1px solid var\(--ls-border-color\)/m);
    expect(css).toMatch(
      /:root:is\(\[data-theme\], :not\(\[data-theme\]\)\) \.custom-context-menu,[\s\S]*?border-color:\s*var\(--ls-border-color\)/m
    );
    expect(css).toMatch(/\.context-submenu-panel\s*\{[^}]*border:\s*1px solid var\(--ls-border-color\)/m);
  });

  it("el menú contextual «Texto» es más ancho y separa el helper del texto", () => {
    expect(css).toMatch(/#custom-context-menu\s*\{[^}]*min-width:\s*280px/m);
    expect(css).toMatch(/#custom-context-menu \.menu-item\s*\{[^}]*column-gap:\s*12px/m);
  });

  it("los selectores de color reducen su radio al token --ma-radius-sm", () => {
    expect(css).toMatch(/\.context-color-swatch\s*\{[^}]*border-radius:\s*var\(--ma-radius-sm\)/m);
    expect(css).not.toMatch(/\.context-color-swatch\s*\{[^}]*border-radius:\s*50%/m);
    expect(css).toMatch(
      /\.context-color-mode input\[type="radio"\]\s*\{[^}]*border-radius:\s*var\(--ma-radius-sm\)/m
    );
    expect(css).toMatch(
      /\.context-color-mode input\[type="radio"\]\s*\{[^}]*appearance:\s*none/m
    );
  });
});
