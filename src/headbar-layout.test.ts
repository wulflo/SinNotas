import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");

describe("topbar de Desktop", () => {
  it("el nombre de la nota y su contenedor con borde están ocultos", () => {
    expect(css).toMatch(/\.headbar-page-breadcrumb\s*\{[^}]*display:\s*none/m);
  });

  it("nota seleccionada sin barra izquierda y paginación sin contenedor", () => {
    expect(css).toMatch(/#app \.vault-tree-page\.active \{[^}]*box-shadow:\s*none/m);
    expect(css).toMatch(/#app \.headbar \.nav-history \{[^}]*border:\s*0/m);
  });

  it("los botones de inicio/final imitan la paginación de la topbar", () => {
    expect(css).toMatch(/\.note-scroll-nav-button \{[^}]*width:\s*28px[^}]*border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%/m);
    expect(css).toMatch(/\.note-scroll-nav-button \{[^}]*border-radius:\s*var\(--ma-radius-md\)/m);
    expect(css).toMatch(/\.note-scroll-nav \{[^}]*border:\s*0/m);
    expect(css).toMatch(/\.note-scroll-nav \{[^}]*background:\s*transparent/m);
  });

  it("sidebar principal y topbar usan el estilo de la sidebar de Ajustes", () => {
    const border = /border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%, var\(--ls-border-color\)\)/;
    expect(css).toMatch(new RegExp(String.raw`#app \.sidebar-nav \.nav-item,[\s\S]*?#app \.headbar \.pomodoro-time-pill \{[^}]*${border.source}`, "m"));
    expect(css).toMatch(/#app \.sidebar-left\s*\{[^}]*border-right:\s*1px solid var\(--ls-border-color\)/m);
    expect(css).toMatch(/#app \.vault-tree-page\.active\s*\{[^}]*box-shadow:\s*inset 3px 0 0 var\(--ls-accent\)/m);
  });

  it("sidebar y topbar comparten una superficie neutra, sin tinte de acento", () => {
    expect(css).not.toMatch(/--ls-accent-surface/);
    expect(css).toMatch(
      /\.sidebar-left \{\n\s*background: var\(--visual-prefix-bg\)/m
    );
    expect(css).toMatch(/\.sidebar-footer\s*\{[^}]*border-top:\s*0/m);
  });
});
