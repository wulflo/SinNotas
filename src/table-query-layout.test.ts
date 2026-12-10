import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const desktopCss = readFileSync(`${root}src/style.css`, "utf8");
const reviewCss = readFileSync(`${root}src/mobile/mobile.css`, "utf8");

describe("bullet con tabla en el editor", () => {
  it("centra el marcador verticalmente", () => {
    expect(desktopCss).toMatch(/\.block-row\.has-table\s*\{[^}]*align-items:\s*center/m);
  });
});

describe("bloques {{query ...}}", () => {
  it("desktop: ancho fit-content y borde derivado del acento", () => {
    expect(desktopCss).toMatch(/\.query-result-container\s*\{[^}]*width:\s*fit-content/m);
    expect(desktopCss).toMatch(/\.query-result-container\s*\{[^}]*max-width:\s*100%/m);
    expect(desktopCss).toMatch(/\.query-result-container\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\)/m);
  });

  it("mobile: misma medida y borde del acento", () => {
    expect(reviewCss).toMatch(/\.mobile-page-editor \.query-result-container\s*\{[^}]*width:\s*fit-content/m);
    expect(reviewCss).toMatch(/\.mobile-page-editor \.query-result-container\s*\{[^}]*border:\s*1px solid var\(--ls-accent\)/m);
  });
});
