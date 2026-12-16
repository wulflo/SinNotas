// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { renderPomodoroPanel, type PomodoroPanelHost } from "./pomodoro-panel";

function host(overrides: Partial<PomodoroPanelHost> = {}): PomodoroPanelHost {
  return {
    getDurations: () => ({
      focusMinutes: 25,
      breakMinutes: 5,
      longBreakMinutes: 15,
      sessionsBeforeLongBreak: 4,
    }),
    writeDuration: vi.fn((_field, value: number) => value),
    isTimerRunning: () => false,
    getPhase: () => "focus",
    preparePhase: vi.fn(),
    toggle: vi.fn(),
    skip: vi.fn(),
    reset: vi.fn(),
    getSaveMode: () => "on-complete",
    setSaveMode: vi.fn(),
    isCountUp: () => false,
    setCountUp: vi.fn(),
    isGlow: () => true,
    setGlow: vi.fn(),
    isSound: () => true,
    setSound: vi.fn(),
    updateUi: vi.fn(),
    loadState: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("renderPomodoroPanel", () => {
  it("pinta reloj, controles, ajustes y estado", () => {
    const panel = document.createElement("div");
    const options = host();
    renderPomodoroPanel(panel, options);
    expect(panel.querySelector("[data-pomodoro-clock]")).toBeTruthy();
    expect(panel.querySelector("[data-pomodoro-time]")).toBeTruthy();
    expect(panel.querySelectorAll("[data-pomodoro-phase]")).toHaveLength(3);
    expect(panel.querySelector("[data-pomodoro-skip]")).toBeTruthy();
    expect(panel.querySelectorAll(".mobile-pomodoro-field")).toHaveLength(5);
    expect(panel.querySelectorAll(".mobile-pomodoro-check")).toHaveLength(3);
    expect(panel.querySelector("[data-pomodoro-status]")).toBeTruthy();
    expect(options.loadState).toHaveBeenCalled();
    expect(options.updateUi).toHaveBeenCalled();
  });

  it("cablea las acciones", () => {
    const panel = document.createElement("div");
    const options = host();
    renderPomodoroPanel(panel, options);
    panel.querySelector<HTMLButtonElement>("[data-pomodoro-toggle]")?.click();
    panel.querySelector<HTMLButtonElement>("[data-pomodoro-skip]")?.click();
    panel.querySelectorAll<HTMLButtonElement>("[data-pomodoro-phase]")[1]?.click();
    const duration = panel.querySelector<HTMLInputElement>(".mobile-pomodoro-field input");
    if (duration) {
      duration.value = "40";
      duration.dispatchEvent(new Event("change"));
    }
    expect(options.toggle).toHaveBeenCalled();
    expect(options.skip).toHaveBeenCalled();
    expect(options.preparePhase).toHaveBeenCalledWith("short-break");
    expect(options.writeDuration).toHaveBeenCalledWith("focus", 40);
    const check = panel.querySelector<HTMLInputElement>(".mobile-pomodoro-check input");
    if (check) {
      check.checked = true;
      check.dispatchEvent(new Event("change"));
    }
    expect(options.setCountUp).toHaveBeenCalledWith(true);
  });
});
