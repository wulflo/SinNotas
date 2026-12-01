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

  it("los desplegables y las casillas de activación usan el mismo borde", () => {
    expect(css).toMatch(
      /\.mobile-pomodoro-field input,[\s\S]*?\.mobile-pomodoro-field \.custom-select\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--mobile-accent\) 48%/m
    );
    expect(css).toMatch(
      /\.mobile-pomodoro-check\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--mobile-accent\) 48%/m
    );
  });
});
