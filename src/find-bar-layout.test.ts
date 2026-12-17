import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const html = readFileSync(`${root}index.html`, "utf8");
const css = readFileSync(`${root}src/style.css`, "utf8");

describe("barra de búsqueda dentro de la nota", () => {
  it("usa iconos SVG tokenizados, sin sombra y con borde de acento", () => {
    expect((html.match(/class="note-find-icon"/g) ?? []).length).toBe(3);
    expect(css).toMatch(/\.note-find-bar\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%/m);
    expect(css).toMatch(/\.note-find-bar\s*\{[^}]*box-shadow:\s*none/m);
    expect(css).toMatch(/\.note-find-icon\s*\{[^}]*stroke:\s*currentColor/m);
  });

  it("los botones son pequeños y no tienen borde propio", () => {
    expect(css).toMatch(/\.note-find-button\s*\{[^}]*width:\s*20px[^}]*border:\s*0/m);
  });

  it("se mantiene visible al desplazar una nota larga", () => {
    expect(css).toMatch(/\.note-find-bar\s*\{[^}]*position:\s*sticky[^}]*top:\s*8px/m);
    // Si el wrapper se estira al alto del scrollport, sticky se limita a esa
    // primera pantalla y la barra desaparece al bajar por una nota larga.
    expect(css).toMatch(
      /#view-editor > \.content-scroll > \.canvas-wrapper\s*\{[^}]*align-self:\s*flex-start/m
    );
  });
});
