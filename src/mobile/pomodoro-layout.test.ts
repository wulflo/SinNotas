import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");

describe("Pomodoro en Mobile", () => {
  it("la píldora del temporizador no tiene fondo interior", () => {
    expect(css).toMatch(/\.mobile-pomodoro-clock\s*\{[^}]*background:\s*transparent/m);
    expect(css).toMatch(/\.mobile-pomodoro-clock \.pomodoro-bead\s*\{[^}]*background:\s*var\(--pomodoro-color\)/m);
  });

  it("todos los botones comparten borde y la fase activa usa acento al 10 %", () => {
    expect(css).toMatch(
      /\.mobile-pomodoro-row \.mobile-task-filter\s*\{[^}]*border-color:\s*color-mix\(in srgb, var\(--mobile-accent\) 48%/m
    );
    expect(css).toMatch(
      /\.mobile-pomodoro-row button\[aria-pressed="true"\]\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--mobile-accent\) 10%/m
    );
  });

  it("los controles usan el ancho de su contenido y se centran en filas", () => {
    expect(css).toMatch(/\.mobile-pomodoro-controls\s*\{[^}]*justify-content:\s*center/m);
    expect(css).toMatch(/\.mobile-pomodoro-row\s*\{[^}]*flex:\s*1 0 100%/m);
    expect(css).toMatch(/\.mobile-pomodoro-row button\s*\{[^}]*width:\s*fit-content/m);
    expect(css).toMatch(/@media \(min-width: 560px\)\s*\{[\s\S]*?\.mobile-pomodoro-row\s*\{\s*flex:\s*0 0 auto/m);
  });

  it("el contador ocupa el 80 % del ancho vertical y se amplía en horizontal", () => {
    expect(css).toMatch(/\.mobile-pomodoro-clock\s*\{[^}]*width:\s*min\(80vw, 100%\)/m);
    expect(css).toMatch(/@media \(min-width: 560px\)\s*\{\s*\.mobile-pomodoro-clock\s*\{[^}]*width:\s*clamp\(340px, 55%, 520px\)[\s\S]*?\.mobile-pomodoro-row\s*\{\s*flex:\s*0 0 auto/m);
  });

  it("los campos numéricos usan el ancho de su cifra y alinean sus inputs", () => {
    expect(css).toMatch(/\.mobile-pomodoro-field\s*\{[^}]*justify-content:\s*space-between/m);
    expect(css).toMatch(/\.mobile-pomodoro-field input\s*\{[^}]*width:\s*6ch/m);
    expect(css).toMatch(/@supports \(field-sizing: content\)\s*\{\s*\.mobile-pomodoro-field input\s*\{[^}]*width:\s*fit-content/m);
  });

  it("las opciones del temporizador usan interruptores y agrupan su borde", () => {
    expect(css).toMatch(/\.mobile-pomodoro-field input,[\s\S]*?\.mobile-pomodoro-field \.custom-select\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--mobile-accent\) 48%/m);
    expect(css).toMatch(/\.mobile-pomodoro-checks\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--mobile-accent\) 40%/m);
    expect(css).toMatch(/\.mobile-pomodoro-check input\s*\{[^}]*appearance:\s*none/m);
    expect(css).toMatch(/\.mobile-pomodoro-check input:checked\s*\{[^}]*background:\s*var\(--mobile-accent\)/m);
  });
});
