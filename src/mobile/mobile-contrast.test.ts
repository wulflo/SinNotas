import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Contraste de superficies con degradado: el texto debe usar los tokens del
 * tema (que se adaptan al acento), nunca blanco fijo sobre un acento que puede
 * ser claro.
 */
const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");

describe("contraste del logo Mobile", () => {
  it("el logo sobre el degradado de acento usa el token de contraste", () => {
    const logoBlock = css.match(/\.mobile-logo \{[\s\S]*?\n\}/)?.[0] ?? "";
    expect(logoBlock).toContain("linear-gradient");
    expect(logoBlock).toContain("color: var(--mobile-on-accent, var(--md-on-primary));");
    expect(logoBlock).not.toContain("color: #fff;");
  });

  it("el override del header mantiene el token", () => {
    const block = css.match(/\.mobile-header \.mobile-logo \{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(block).toContain("color: var(--mobile-on-accent, var(--md-on-primary));");
  });
});
