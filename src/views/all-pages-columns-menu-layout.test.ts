import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const css = readFileSync(`${root}style.css`, "utf8");

/** El menú de columnas debe abrirse hacia el área visible de la tabla. */
function menuRule(): string {
  const rule = css.match(/\.all-pages-columns-menu\s*\{([^}]*)\}/)?.[1] ?? "";
  return rule.replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("Todas las páginas: menú de columnas", () => {
  it("se ancla al lado izquierdo del botón", () => {
    expect(menuRule()).toMatch(/left:\s*0/);
  });

  it("no se abre hacia la izquierda", () => {
    expect(menuRule()).not.toMatch(/right:\s*0/);
  });
});
