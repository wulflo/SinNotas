import { describe, expect, it } from "vitest";
import {
  POMODORO_SETTING_KEYS,
  normalizePomodoroSetting,
  readPomodoroSettings,
  writePomodoroSetting,
} from "./pomodoro-settings";

function storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("preferencias del Pomodoro", () => {
  it("acota cada campo a su rango y cae al valor por defecto", () => {
    expect(normalizePomodoroSetting("focus", "0")).toBe(25);
    expect(normalizePomodoroSetting("focus", "no")).toBe(25);
    expect(normalizePomodoroSetting("focus", 999)).toBe(120);
    expect(normalizePomodoroSetting("break", 0.4)).toBe(1);
    expect(normalizePomodoroSetting("sessions", 7.6)).toBe(8);
  });

  it("lee los valores guardados o los por defecto", () => {
    expect(readPomodoroSettings(storage())).toEqual({
      focusMinutes: 25,
      breakMinutes: 5,
      longBreakMinutes: 15,
      sessionsBeforeLongBreak: 4,
    });
    expect(
      readPomodoroSettings(
        storage({
          [POMODORO_SETTING_KEYS.focus]: "50",
          [POMODORO_SETTING_KEYS.break]: "10",
          [POMODORO_SETTING_KEYS.longBreak]: "30",
          [POMODORO_SETTING_KEYS.sessions]: "6",
        })
      )
    ).toEqual({
      focusMinutes: 50,
      breakMinutes: 10,
      longBreakMinutes: 30,
      sessionsBeforeLongBreak: 6,
    });
  });

  it("escribe acotado y devuelve el valor final", () => {
    const store = storage();
    expect(writePomodoroSetting(store, "focus", 500)).toBe(120);
    expect(store.data.get(POMODORO_SETTING_KEYS.focus)).toBe("120");
  });
});
