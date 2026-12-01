import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");

describe("Ajustes en Mobile", () => {
  it("todos los botones comparten el borde de acento atenuado", () => {
    for (const selector of [
      "mobile-theme-option",
      "mobile-accent-option",
      "mobile-lang-option",
      "mobile-settings-actions button",
    ]) {
      expect(css).toContain(`.mobile-section-view-body .${selector}`);
    }
    const rule = css.match(
      /\.mobile-section-view-body \.mobile-settings-actions button\s*\{([^}]*)\}/m
    );
    expect(rule?.[1]).toMatch(
      /border-color:\s*color-mix\(in srgb, var\(--mobile-accent\) 48%, var\(--mobile-border\)\)/
    );
  });
});
