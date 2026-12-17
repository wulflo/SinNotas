import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");

describe("tarjeta de página en Mobile", () => {
  it("el botón interno no pinta un recuadro cuadrado sobre la tarjeta redondeada", () => {
    // La capa PNB no debe dar fondo al botón que abre la página: la
    // superficie la pinta `.mobile-page-item` (redondeada y con borde).
    expect(css).toMatch(
      /\.mobile-shell \.mobile-page-open,\s*\n\.mobile-shell \.mobile-page-open:hover\s*\{[^}]*background:\s*transparent/m
    );
    expect(css).toMatch(/\.mobile-page-item\s*\{[^}]*border-radius:/m);
  });
});
