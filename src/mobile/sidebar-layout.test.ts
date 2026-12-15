import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const app = readFileSync(fileURLToPath(new URL("./review-app.ts", import.meta.url)), "utf8");
const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");
const sheets = readFileSync(fileURLToPath(new URL("./sidebar-sheets.ts", import.meta.url)), "utf8");

describe("Sidebar de Mobile (F9)", () => {
  it("mantiene las diez secciones con data-section / data-action", () => {
    const nav = app.match(/<nav class="mobile-sidebar-sections"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(nav.match(/data-section="/g) ?? []).toHaveLength(9);
    expect(nav).toContain('data-action="toggle-learning"');
    expect(nav).toContain('aria-label="${translate("Secciones")}"');
    expect(nav).not.toContain("<small>");
    expect(nav).toContain("<strong>${translate(\"Repaso\")}</strong>");
  });

  it("la sidebar persistente no es un diámodal", () => {
    const sidebar = app.match(/<aside class="mobile-sidebar"[\s\S]*?>\s*<header/)?.[0] ?? "";
    expect(sidebar).not.toContain('role="dialog"');
    expect(sidebar).not.toContain('aria-modal="true"');
    expect(sidebar).toContain('id="mobile-sidebar"');
    expect(app).toContain('aria-controls="mobile-sidebar"');
  });

  it("aria-expanded cambia al abrir y cerrar", () => {
    const open = app.match(/private openSidebar\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
    const close = app.match(/private closeSidebar\([^)]*\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(open).toContain('setAttribute("aria-expanded", "true")');
    expect(close).toContain('setAttribute("aria-expanded", "false")');
    expect(open).toContain('setSidebarLabel("Cerrar secciones")');
    expect(close).toContain('setSidebarLabel("Abrir secciones")');
    expect(open).toContain("is-open");
    expect(open).toContain("is-expanded");
    expect(app).toContain("if (this.sidebarExpanded) this.closeSidebar();");
    expect(app).toContain("else this.openSidebar();");
  });

  it("las hojas montadas como sección vuelven a su scrim antes de cambiar", () => {
    expect(sheets).toMatch(
      /park\(\): void \{[\s\S]*?\[this\.refs\.fsrsSheet[\s\S]*?\[this\.refs\.decksSheet[\s\S]*?\[this\.refs\.settingsSheet[\s\S]*?mobile-settings-editor/
    );
    const open = app.match(/private openSidebarSection\([\s\S]*?\n  \}/)?.[0] ?? "";
    expect(open).toContain("this.sidebarSheets().park();");
    const close = app.match(/private closeSidebarSection\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(close).toContain("this.sidebarSheets().park();");
  });

  it("Escape cierra la sidebar off-canvas", () => {
    expect(app).toContain("this.sidebarExpanded && this.isSidebarOverlay()");
    expect(app).toContain("return isSidebarOverlay();");
    expect(sheets).toBeTruthy();
    const chrome = readFileSync(fileURLToPath(new URL("./sidebar-chrome.ts", import.meta.url)), "utf8");
    expect(chrome).toContain('window.matchMedia("(max-width: 479px)").matches');
  });

  it("una sola barra de scroll: la sidebar y el contenido no duplican scroll", () => {
    const shell = css.match(/\.mobile-shell\s*\{[^}]*\}/)?.[0] ?? "";
    expect(shell).toContain("display: grid");
    expect(shell).not.toContain("overflow");
    const content = css.match(/\.mobile-content\s*\{[^}]*\}/)?.[0] ?? "";
    expect(content).toContain("overflow: hidden");
    expect(css).toMatch(/\.mobile-sidebar\s*\{[^}]*overflow-y:\s*auto/m);
    expect(css).toMatch(/\.mobile-main\s*\{[^}]*overflow-y:\s*auto/m);
  });

  it("tokens y breakpoints de la sidebar", () => {
    expect(css).toContain("--mobile-sidebar-width:");
    expect(css).toContain("--mobile-sidebar-scrim:");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toMatch(/\.mobile-sidebar-action\s*\{[^}]*min-height:\s*48px/m);
    expect(css).toContain("--mobile-safe-area-top");
  });

  it("la rejilla del botón usa una sola fila", () => {
    expect(css).toMatch(/\.mobile-sidebar-action\s*\{[^}]*grid-template-rows:\s*auto\s*;/m);
    expect(css).not.toMatch(/\.mobile-sidebar-action small\s*\{/);
  });
});
