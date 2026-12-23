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
    expect(css).toMatch(/\.journals-list-controls \{[^}]*justify-content:\s*flex-start/m);
    expect(css).not.toMatch(/\.journals-list-controls \{[^}]*justify-content:\s*space-between/m);
  });

  it("las filas no tienen sangría horizontal y se alinean con el título", () => {
    expect(css).toMatch(/#view-journals \.journals-list-item \{[^}]*padding:\s*11px\s+0;/m);
  });

  it("los paginadores son carruseles con botones centrados de 24 px", () => {
    expect(css).toMatch(
      /\.journals-carousel-arrow\s*\{[^}]*display:\s*inline-flex[^}]*align-items:\s*center[^}]*justify-content:\s*center/m
    );
    expect(css).toMatch(/\.journals-carousel-arrow\s*\{[^}]*width:\s*24px[^}]*height:\s*24px/m);
    expect(css).toMatch(/\.journals-carousel-value\s*\{[^}]*height:\s*24px/m);
  });

  it("cada paginador es un solo grupo y el de páginas se oculta con una sola", () => {
    expect(css).toMatch(
      /\.journals-size-group,\s*\n\.journals-pagination\s*\{[^}]*border-radius/m
    );
    expect(css).toMatch(/\.journals-pagination\[hidden\]\s*\{[^}]*display:\s*none/m);
  });
});
