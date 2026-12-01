// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  POMODORO_BEAD_COUNT,
  beadFillRatio,
  beadPosition,
  buildPomodoroBeads,
  renderPomodoroBeads,
} from "./pomodoro-beads";

describe("cuentas del Pomodoro", () => {
  it("el progreso tiñe las cuentas en orden, no al azar", () => {
    expect(beadFillRatio(0, 0)).toBe(0);
    expect(beadFillRatio(0, 1)).toBe(1);
    expect(beadFillRatio(POMODORO_BEAD_COUNT - 1, 1)).toBe(1 / 6);

    const progress = 0.5;
    const fills = Array.from({ length: POMODORO_BEAD_COUNT }, (_value, index) =>
      beadFillRatio(index, progress)
    );
    // Ninguna cuenta posterior puede estar más teñida que una anterior.
    for (let index = 1; index < fills.length; index += 1) {
      expect(fills[index]).toBeLessThanOrEqual(fills[index - 1]);
    }
    expect(fills[0]).toBe(1);
    // La cuenta 16 está en la punta difuminada; la 17 aún no se tiñe.
    expect(fills[16]).toBeGreaterThan(0);
    expect(fills[17]).toBe(0);
  });

  it("satura progresos fuera de rango", () => {
    expect(beadFillRatio(0, -1)).toBe(0);
    expect(beadFillRatio(0, 2)).toBe(1);
    expect(beadFillRatio(-1, 1)).toBe(0);
    expect(beadFillRatio(POMODORO_BEAD_COUNT, 1)).toBe(0);
  });

  it("vira de forma escalonada, sin tonos intermedios", () => {
    const host = document.createElement("div");
    buildPomodoroBeads(host);
    const first = host.querySelector<HTMLElement>("[data-bead='0']");
    renderPomodoroBeads(host, 0);
    expect(first?.classList.contains("is-filled")).toBe(false);

    // Cada cuenta cambia de golpe: no se escriben colores mezclados.
    renderPomodoroBeads(host, 0.4);
    expect(host.querySelectorAll(".is-filled")).toHaveLength(14);
    expect(first?.style.getPropertyValue("--bead-color")).toBe("");

    renderPomodoroBeads(host, 1);
    expect(host.querySelectorAll(".is-filled")).toHaveLength(POMODORO_BEAD_COUNT);
  });

  it("reparte 34 cuentas por el perímetro de la píldora", () => {
    const positions = Array.from({ length: POMODORO_BEAD_COUNT }, (_value, index) => beadPosition(index));
    expect(positions).toHaveLength(34);
    positions.forEach(({ x, y }) => {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(220);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(58);
    });
    // La primera cuenta va en el tramo superior y la mitad, en el inferior.
    expect(positions[0].y).toBe(0);
    expect(positions[17].y).toBe(58);
  });
});
