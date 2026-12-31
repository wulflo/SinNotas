import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");
const settingsCss = css.slice(css.indexOf("#settings-overlay .settings-dropdown-menu.m3-surface"));
const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
const source = readFileSync(fileURLToPath(new URL("../src/desktop.ts", import.meta.url)), "utf8");

describe("menú de ajustes de Desktop", () => {
  it("usa la superficie plana de la app, sin resplandor ajeno", () => {
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-dropdown-menu\.m3-surface\s*\{[^}]*background:\s*var\(--ls-bg-primary\)/m
    );
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-dropdown-menu::before,[\s\S]*?opacity:\s*0/m
    );
  });

  it("aplica bordes de acento a pestañas, tarjetas, campos y botones", () => {
    for (const selector of [
      "#settings-overlay .settings-tab",
      "#settings-overlay .sync-box",
      "#settings-overlay .custom-select",
      "#settings-overlay .font-option-btn",
      "#settings-overlay .settings-shortcut",
    ]) {
      expect(settingsCss).toContain(selector);
    }
    const borders = settingsCss.match(
      /color-mix\(in srgb, var\(--ls-accent\) 48%, var\(--ls-border-color\)\)/g
    );
    expect(borders?.length ?? 0).toBeGreaterThanOrEqual(5);
  });

  it("los títulos de sección usan el color de texto de la app", () => {
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-section-title\s*\{[^}]*color:\s*var\(--ls-text-muted\)/m
    );
  });

  it("el relleno de las muestras de acento es concéntrico con su borde", () => {
    expect(css).toMatch(
      /\.accent-option::after\s*\{[^}]*border-radius:\s*calc\(var\(--ls-accent-option-radius\) - 2px\)/m
    );
  });

  it("el switch de tema usa la superficie rellena y el radio de la app", () => {
    expect(css).toMatch(/--ls-theme-switch-radius:\s*var\(--ma-radius-lg\)/);
    expect(css).toMatch(/--ls-theme-switch-border-width:\s*0px/);
    expect(css).toMatch(
      /#settings-overlay \.theme-switch\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--ls-text-title\) 16%/
    );
    expect(css).toMatch(
      /#settings-overlay \.theme-switch-thumb\s*\{[^}]*border-radius:\s*calc\(var\(--ls-theme-switch-radius\) - 2px\)/m
    );
    expect(css).toMatch(/#settings-overlay \.theme-switch-moon\s*\{\s*order:\s*-1/m);
  });

  it("los charts de Estadísticas no llevan bordes y contrastan por fondo", () => {
    expect(settingsCss).toMatch(
      /#settings-overlay \.stats-card,\s*#settings-overlay \.stats-kpi \{\s*border:\s*0;\s*\}/m
    );
    expect(settingsCss).toMatch(
      /#settings-overlay \.stats-card \{[^}]*background:\s*color-mix\(in srgb, var\(--ls-accent\) 7%/m
    );
    expect(settingsCss).toMatch(
      /#settings-overlay \.stats-kpi \{[^}]*background:\s*linear-gradient\(/m
    );
  });

  it("el menú del grafo no lleva bordes y separa por superficie", () => {
    expect(css).toMatch(
      /#view-graph #btn-toggle-graph-settings \{[^}]*border:\s*0;/m
    );
    expect(css).toMatch(
      /#view-graph #graph-settings-panel \{[^}]*border:\s*0;[^}]*background:\s*var\(--ls-bg-tertiary\)/m
    );
    expect(css).toMatch(
      /#view-graph #graph-settings-panel \.sync-box,\s*\n#view-graph #graph-settings-panel \.graph-settings-box \{[^}]*border:\s*0;[^}]*background:\s*var\(--ls-bg-primary\)/m
    );
    expect(css).toMatch(
      /#view-graph #graph-settings-panel \.graph-toolbar-header \{\s*border-bottom:\s*0;\s*\}/m
    );
  });

  it("la sidebar tiene divisor, iconos tokenizados y variantes de hue", () => {
    const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
    expect((html.match(/class="settings-tab-icon"/g) ?? []).length).toBe(7);
    expect((html.match(/class="settings-title-icon"/g) ?? []).length).toBe(6);
    expect(css).toMatch(
      /#settings-overlay :is\([\s\S]*?\.settings-tabs[\s\S]*?border:\s*0 !important/m
    );
    expect(css).toMatch(
      /#settings-overlay \.settings-tab\.active,[\s\S]*?background:\s*var\(--ls-accent(?:-gradient)?\) !important/m
    );
    expect(settingsCss).toMatch(/--ls-option-hue:\s*var\(--ls-accent-hue-[12]\)/);
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-tab\[data-settings-tab="about"\] \{[^}]*margin-top:\s*auto/m
    );
  });

  it("la paginación de Estadísticas usa chevrons SVG del tamaño de control", () => {
    expect(css).toMatch(
      /#settings-overlay \.stats-toolbar \.font-option-btn\s*\{[^}]*width:\s*26px/m
    );
    expect(html).toMatch(/id="stats-year-prev"[^>]*><svg/);
    expect(html).toMatch(/id="stats-year-next"[^>]*><svg/);
  });

  it("el panel de productividad enlaza a Enfoque › Estadísticas", () => {
    expect(html).toMatch(/id="btn-productivity-stats"[^>]*>Ver estadísticas</);
    expect(source).toMatch(
      /btnProductivityStats\?\.addEventListener\("click", \(\) => openFocusSettings\("statistics"\)\)/
    );
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-tabs\s*\{[^}]*overflow:\s*visible/m
    );
  });
});
