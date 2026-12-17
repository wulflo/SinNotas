import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Los menús y diálogos flotantes de Desktop (exportación en masa, editor de
 * oclusiones, mantenimiento, historial…) deben compartir el radio del menú de
 * Configuración. La regla vive al final de `style.css` para ganar los empates
 * de especificidad de la capa de tema.
 */
const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");
const floatingBlock = css.slice(css.lastIndexOf("--ls-floating-radius: var(--ma-radius-2xl)"));

describe("radio de superficies flotantes", () => {
  it("usa el mismo radio que Configuración (--ma-radius-2xl)", () => {
    expect(css).toContain("--ls-floating-radius: var(--ma-radius-2xl)");
    // El menú de Ajustes es la referencia de la escala.
    expect(css).toMatch(
      /#settings-overlay \.settings-dropdown-menu\.m3-surface\s*\{[^}]*border-radius:\s*var\(--ma-radius-2xl\)/m
    );
  });

  it("cubre menús y diálogos flotantes de Desktop", () => {
    for (const selector of [
      ".custom-context-menu",
      ".table-context-menu",
      ".search-results-dropdown",
      ".page-export-dropdown",
      ".slash-command-menu",
      ".wikilink-autocomplete",
      ".app-dialog",
      ".image-occlusion-dialog",
      ".card-editor-dialog",
      ".shortcuts-modal",
      ".vault-manager",
      ".concept-map-modal",
      ".history-modal",
    ]) {
      expect(floatingBlock).toContain(selector);
    }
    expect(floatingBlock).toMatch(/border-radius:\s*var\(--ls-floating-radius\)/);
  });

  it("la hoja de oclusión en repaso conserva el corte inferior", () => {
    expect(floatingBlock).toMatch(
      /\.image-occlusion-overlay\.is-review-occlusion \.image-occlusion-dialog\s*\{[^}]*border-radius:\s*var\(--ls-floating-radius\) var\(--ls-floating-radius\) 0 0/
    );
  });
});
