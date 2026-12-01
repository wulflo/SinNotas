import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");

describe("lista de diarios", () => {
  it("las filas no llevan borde en ningún tema", () => {
    expect(css).toMatch(
      /:root:is\(\[data-theme\], :not\(\[data-theme\]\)\) #view-journals \.journals-list-item \{[^}]*border:\s*0/m
    );
    expect(css).not.toMatch(/#view-journals \.journals-list-item \{[^}]*border:\s*1px/m);
  });

  it("los controles van centrados sin hueco de `space-between`", () => {
    expect(css).toMatch(/\.journals-list-controls \{[^}]*justify-content:\s*center/m);
    expect(css).not.toMatch(/\.journals-list-controls \{[^}]*justify-content:\s*space-between/m);
  });

  it("las filas no tienen sangría horizontal y se alinean con el título", () => {
    expect(css).toMatch(/#view-journals \.journals-list-item \{[^}]*padding:\s*11px\s+0;/m);
  });

  it("la paginación no tiene borde ni fondo", () => {
    expect(css).toMatch(
      /:root:is\(\[data-theme\], :not\(\[data-theme\]\)\) #view-journals \.btn-pagination \{[^}]*border:\s*0[^}]*background:\s*transparent/m
    );
  });
});
