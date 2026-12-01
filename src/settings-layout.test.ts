import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");
const settingsCss = css.slice(css.indexOf("#settings-overlay .settings-dropdown-menu.m3-surface"));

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

  it("los charts de Estadísticas usan el borde de acento", () => {
    expect(settingsCss).toMatch(
      /#settings-overlay \.stats-card,\s*#settings-overlay \.stats-kpi \{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%/m
    );
  });

  it("la sidebar tiene divisor, iconos tokenizados y variantes de hue", () => {
    const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
    expect((html.match(/class="settings-tab-icon"/g) ?? []).length).toBe(7);
    expect((html.match(/class="settings-title-icon"/g) ?? []).length).toBe(7);
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-tabs\s*\{[^}]*border-right:\s*1px solid var\(--ls-border-color\)/m
    );
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-tab\.active\s*\{[^}]*box-shadow:\s*inset 3px 0 0/m
    );
    expect(settingsCss).toMatch(/--ls-option-hue:\s*var\(--ls-accent-hue-[12]\)/);
    expect(settingsCss).toMatch(
      /#settings-overlay \.settings-tab\[data-settings-tab="about"\] \{[^}]*margin-top:\s*auto/m
    );
  });
});
