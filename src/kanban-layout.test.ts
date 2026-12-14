import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../src/style.css", import.meta.url)), "utf8");

describe("Seguimiento de tareas en Desktop", () => {
  it("los botones «Añadir tarea» se ajustan al texto, se centran y usan su color al 10 %", () => {
    expect(css).toMatch(/\.kanban-add-task\s*\{[^}]*width:\s*fit-content/m);
    expect(css).toMatch(/\.kanban-add-task\s*\{[^}]*margin:\s*12px auto 6px/m);
    expect(css).toMatch(
      /\.kanban-add-task\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--kanban-accent\) 10%/m
    );
  });

  it("las columnas llevan borde de 2 px del color de su botón y radio suavizado", () => {
    expect(css).toMatch(
      /\.kanban-column\s*\{[^}]*border:\s*2px solid color-mix\(in srgb, var\(--kanban-accent\) 45%, transparent\)/m
    );
    expect(css).toMatch(
      /\.kanban-column\s*\{[^}]*border-radius:\s*calc\(var\(--ma-radius-2xl\) \+ 2px\)/m
    );
    expect(css).not.toMatch(
      /\.kanban-column\s*\{[^}]*box-shadow:\s*inset 0 0 0 1px var\(--ma-glass-border\)/m
    );
  });

  it("los títulos de las columnas no llevan punto con sombra a la izquierda", () => {
    expect(css).not.toMatch(/\.kanban-column-header > span:first-of-type::before/);
  });

  it("los títulos de columna usan el color del botón, mayúsculas y más peso", () => {
    expect(css).toMatch(/\.kanban-column-header\s*\{[^}]*color:\s*var\(--kanban-accent\)/m);
    expect(css).toMatch(/\.kanban-column-header\s*\{[^}]*text-transform:\s*uppercase/m);
    expect(css).toMatch(/\.kanban-column-header\s*\{[^}]*font-weight:\s*700/m);
  });

  it("las tarjetas llevan el tinte de su subsección", () => {
    expect(css).toMatch(
      /:root:is\(\[data-theme\], :not\(\[data-theme\]\)\) \.kanban-card\s*\{[^}]*background:\s*color-mix\([^}]*var\(--kanban-accent/m
    );
    expect(css).toMatch(
      /\.kanban-card\s*\{[^}]*border-radius:\s*var\(--ma-radius-xl\)[^}]*border:\s*1px solid\s+color-mix\(in srgb, var\(--kanban-accent/m
    );
    // En claro el tinte se suaviza.
    expect(css).toMatch(
      /:root\[data-theme="light"\] \.kanban-card\s*\{[^}]*background:\s*color-mix\([^}]*var\(--kanban-accent[^}]*var\(--md-surface-bright\)/m
    );
  });

  it("los controles del encabezado usan el borde de acento atenuado", () => {
    const border = /color-mix\(in srgb, var\(--ls-accent\) 48%, var\(--ls-border-color\)\)/;
    expect(css).toMatch(new RegExp(String.raw`#kanban-total-count\s*\{[^}]*border:\s*1px solid ${border.source}`, "m"));
    expect(css).toMatch(new RegExp(String.raw`\.kanban-hide-completed-control input\s*\{[^}]*border:\s*1px solid ${border.source}`, "m"));
    expect(css).toMatch(new RegExp(String.raw`\.kanban-hide-completed-control input,[\s\S]*?\.kanban-clean-button\s*\{[^}]*border-color:\s*${border.source}`, "m"));
  });
});
