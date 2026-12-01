import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");
const source = readFileSync(fileURLToPath(new URL("./review-app.ts", import.meta.url)), "utf8");

describe("contexto de la tarjeta en Mobile", () => {
  it("la flecha es un SVG alineado con el texto", () => {
    expect(source).toMatch(/arrow\.innerHTML[\s\S]{0,120}<svg viewBox=/);
    expect(css).toMatch(/\.mobile-parent-arrow\s*\{[^}]*display:\s*inline-flex/m);
    expect(css).toMatch(/\.mobile-parent-arrow svg\s*\{[^}]*stroke:\s*currentColor/m);
  });
});
