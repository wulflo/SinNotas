import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");

describe("Enfoque y repasos en Mobile", () => {
  it("las métricas y los charts usan el mismo borde que los botones", () => {
    const rule = /border:\s*1px solid color-mix\(in srgb, var\(--mobile-accent\) 48%/;
    expect(css).toMatch(new RegExp(String.raw`\.mobile-stats-metric\s*\{[^}]*${rule.source}`, "m"));
    expect(css).toMatch(new RegExp(String.raw`\.mobile-stats-chart\s*\{[^}]*${rule.source}`, "m"));
  });
});
