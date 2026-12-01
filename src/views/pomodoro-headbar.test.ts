import { describe, expect, it } from "vitest";
import { pomodoroHeadbarState } from "./pomodoro-headbar";

const base = {
  isRunning: true,
  isPaused: false,
  isCountUp: false,
  mode: "focus" as const,
  focusCompleted: false,
};

describe("estado del Pomodoro en la topbar", () => {
  it("en reposo no tiene color propio", () => {
    expect(pomodoroHeadbarState(base)).toBe("idle");
  });

  it("la pausa tiene prioridad incluso tras completar un enfoque", () => {
    expect(pomodoroHeadbarState({ ...base, isRunning: false, isPaused: true, mode: "break", focusCompleted: true })).toBe("paused");
  });

  it("el descanso tras un enfoque regresivo completado se marca como completo", () => {
    expect(pomodoroHeadbarState({ ...base, mode: "break", focusCompleted: true })).toBe("complete");
  });

  it("un descanso preparado a mano no cuenta como ciclo cumplido", () => {
    expect(pomodoroHeadbarState({ ...base, mode: "break", focusCompleted: false })).toBe("idle");
  });

  it("el modo progresivo nunca marca ciclo cumplido", () => {
    expect(pomodoroHeadbarState({ ...base, isCountUp: true, mode: "break", focusCompleted: true })).toBe("idle");
  });

  it("un enfoque ya completado pero reiniciado deja de estar completo", () => {
    expect(pomodoroHeadbarState({ ...base, focusCompleted: true })).toBe("idle");
  });
});
