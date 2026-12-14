import { describe, expect, it } from "vitest";
import { nextBreakPhase, phaseDurationSeconds } from "./pomodoro-transitions";

const durations = {
  focusMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
};

describe("transiciones del Pomodoro", () => {
  it("calcula la duración de cada fase", () => {
    expect(phaseDurationSeconds("focus", durations)).toBe(1500);
    expect(phaseDurationSeconds("short-break", durations)).toBe(300);
    expect(phaseDurationSeconds("long-break", durations)).toBe(900);
    expect(phaseDurationSeconds("focus", { ...durations, focusMinutes: 0 })).toBe(1);
    expect(phaseDurationSeconds("focus", { ...durations, focusMinutes: Number.NaN })).toBe(1);
  });

  it("elige descanso largo cada N sesiones", () => {
    expect(nextBreakPhase(1, durations)).toEqual({
      phase: "short-break",
      durationSeconds: 300,
      isLong: false,
    });
    expect(nextBreakPhase(4, durations)).toEqual({
      phase: "long-break",
      durationSeconds: 900,
      isLong: true,
    });
    expect(nextBreakPhase(8, durations).isLong).toBe(true);
    expect(nextBreakPhase(0, durations).isLong).toBe(false);
    expect(nextBreakPhase(1, { ...durations, sessionsBeforeLongBreak: 1 })).toMatchObject({
      phase: "long-break",
      isLong: true,
    });
  });
});
