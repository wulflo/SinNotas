import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");

describe("tareas en Mobile", () => {
  it("los botones «+» y flecha quedan en la esquina derecha de la columna", () => {
    expect(css).toMatch(/\.mobile-task-column-header\s*\{[^}]*justify-content:\s*flex-start/m);
    expect(css).toMatch(
      /\.mobile-task-column-header \.mobile-section-chip-cycle\.mobile-task-add\s*\{[^}]*margin-left:\s*auto/m
    );
  });

  it("el borrado de completadas va dentro de la columna y usa el estilo de la cabecera", () => {
    expect(css).toMatch(
      /\.mobile-task-column\[data-kanban-status="done"\] \.mobile-sidebar-cleanup\s*\{[^}]*border:\s*0/m
    );
    expect(css).toMatch(
      /\.mobile-task-column\[data-kanban-status="done"\] \.mobile-sidebar-cleanup button\s*\{[^}]*background:\s*transparent/m
    );
  });

  it("el paginador usa el mismo botón que «+» y la flecha, sin fondo", () => {
    expect(css).toMatch(/\.mobile-page-button\s*\{[^}]*width:\s*28px/m);
    expect(css).toMatch(/\.mobile-page-button\s*\{[^}]*background:\s*transparent/m);
    expect(css).toMatch(
      /\.mobile-page-button\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--mobile-accent\) 48%/m
    );
  });

  it("la columna ocupa todo el ancho del contenedor de sección", () => {
    expect(css).toMatch(/\.mobile-task-board\s*\{[^}]*width:\s*100%/m);
    expect(css).toMatch(/\.mobile-section-view-body:has\(\.mobile-task-board\)\s*\{[^}]*padding:\s*0/m);
    expect(css).toMatch(
      /\.mobile-section-view-body:has\(\.mobile-task-board\) \.mobile-task-column\s*\{[^}]*border:\s*0/m
    );
  });
});
