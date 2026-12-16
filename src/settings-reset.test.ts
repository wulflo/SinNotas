import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const shortcutsUi = readFileSync(`${root}src/settings/shortcuts-ui.ts`, "utf8");
const appearance = readFileSync(`${root}src/settings/appearance-panel.ts`, "utf8");
const css = readFileSync(`${root}src/style.css`, "utf8");

describe("botones de restaurar en Ajustes", () => {
  it("los atajos usan un icono SVG tokenizado y solo se ofrecen si cambiaron", () => {
    expect(shortcutsUi).toContain('<svg class="shortcut-reset-icon"');
    expect(shortcutsUi).toMatch(/getBinding\(definition\.id\) !== definition\.defaultBinding/);
    expect(css).toMatch(/\.shortcut-reset-icon\s*\{[^}]*stroke:\s*currentColor/m);
  });

  it("el botón de tamaños se muestra solo si hay valores no predeterminados", () => {
    expect(appearance).toMatch(/function syncResetTypographyVisibility/);
    expect(appearance).toMatch(/DEFAULT_FONT_SIZES\[key\]/);
    expect(appearance).toMatch(/btnResetTypography\.hidden = !/);
  });

  it("cada tamaño modificado tiene su propio botón de restaurar", () => {
    expect(appearance).toMatch(/data-font-size-reset/);
    expect(appearance).toMatch(/button\.hidden = currentFontSizes\[key\] === DEFAULT_FONT_SIZES\[key\]/);
    expect(css).toMatch(/\.font-size-reset\s*\{[^}]*border:\s*1px solid color-mix/m);
  });
});
