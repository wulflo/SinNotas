import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");

describe("botones de los diálogos de confirmación", () => {
  it("usan los radios y bordes del resto de botones de la app", () => {
    expect(css).toMatch(/\.app-dialog-actions \.font-option-btn\s*\{[^}]*border-radius:\s*var\(--ma-radius-md\)/m);
    expect(css).toMatch(/\.app-dialog-actions \.font-option-btn\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%/m);
    expect(css).toMatch(/\.app-dialog-actions \.btn-primary\s*\{[^}]*border-radius:\s*var\(--ma-radius-lg\)/m);
  });
});
