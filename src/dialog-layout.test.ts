import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");
const bibCss = readFileSync(fileURLToPath(new URL("../src/bibliography.css", import.meta.url)), "utf8");

describe("botones de los diálogos de confirmación", () => {
  it("usan los radios y bordes del resto de botones de la app", () => {
    expect(css).toMatch(/\.app-dialog-actions \.font-option-btn\s*\{[^}]*border-radius:\s*var\(--ma-radius-md\)/m);
    expect(css).toMatch(/\.app-dialog-actions \.font-option-btn\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%/m);
    expect(css).toMatch(/\.app-dialog-actions \.btn-primary\s*\{[^}]*border-radius:\s*var\(--ma-radius-lg\)/m);
  });
});

describe("PNB en el gestor de bóvedas", () => {
  it("las filas son superficies de acento sin borde", () => {
    expect(css).toMatch(/#vault-manager-overlay \.vault-manager-item\s*\{[^}]*border:\s*0/m);
    expect(css).toMatch(/#vault-manager-overlay \.vault-manager-open\s*\{[^}]*var\(--pnb-fill\)/m);
    expect(css).toMatch(
      /#vault-manager-overlay \.vault-manager-item\.is-active \.vault-manager-open\s*\{[^}]*var\(--pnb-fill\)/m
    );
  });

  it("la acción principal usa PNB en vez del degradado sólido", () => {
    const rule =
      css.match(/#vault-manager-overlay \.vault-manager-footer \.btn-primary\s*\{[^}]*\}/m)?.[0] ?? "";
    expect(rule).toContain("--pnb-fill");
    expect(rule).toContain("box-shadow: none");
  });
});

describe("confirmación por encima de los modales", () => {
  it("el diálogo de confirmar queda sobre el editor de recurso de Bibliografía", () => {
    const zIndex = (source: string, selector: string): number =>
      Number(
        source.match(
          new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[^}]*z-index:\\s*(\\d+)`, "m")
        )?.[1]
      );
    const appDialogZ = zIndex(css, ".app-dialog-overlay");
    expect(appDialogZ).toBeGreaterThan(zIndex(bibCss, ".bib-modal-backdrop"));
    expect(appDialogZ).toBeGreaterThan(zIndex(bibCss, ".bib-modal-backdrop.bib-modal-nested"));
  });
});

describe("variantes de tono del acento", () => {
  it("los rellenos PNB usan el acento de la sección", () => {
    expect(css).toMatch(/--pnb-text:[^;]*var\(--section-accent, var\(--ls-accent\)\)/);
    expect(css).toMatch(/var\(--section-accent, var\(--ls-accent\)\) var\(--pnb-fill\)/);
  });

  it("las variantes son rotaciones OKLCH del acento, no colores literales", () => {
    expect(css).toMatch(/--ls-section-hue-1:\s*oklch\(from var\(--ls-accent\)/);
    expect(css).toMatch(/#view-journals\s*\{\s*--section-accent:/);
  });
});
