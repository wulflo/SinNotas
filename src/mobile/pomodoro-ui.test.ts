// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { emptyPomodoroState, type PomodoroState } from "../editor/pomodoro-state";
import { renderPomodoroUi } from "./pomodoro-ui";

function root(): HTMLElement {
  const element = document.createElement("div");
  element.innerHTML = `
    <div data-pomodoro-clock><div class="pomodoro-beads"></div></div>
    <span data-pomodoro-time></span>
    <span data-pomodoro-status></span>
    <button data-pomodoro-toggle>
      <span class="pomodoro-icon-play"></span>
      <span class="pomodoro-icon-pause" hidden></span>
    </button>
    <button data-pomodoro-phase="focus"></button>
    <button data-pomodoro-phase="short"></button>
    <button data-pomodoro-phase="long"></button>
    <button data-pomodoro-skip></button>
  `;
  document.body.appendChild(element);
  return element;
}

function state(overrides: Partial<PomodoroState> = {}): PomodoroState {
  const now = new Date().toISOString();
  return {
    ...emptyPomodoroState(),
    updatedAt: now,
    heartbeatAt: now,
    startedAt: now,
    status: "running",
    deviceId: "dev-a",
    ownerDeviceId: "dev-a",
    ...overrides,
  };
}

describe("renderPomodoroUi", () => {
  it("pinta el reloj sin horas y el estado de la fase", () => {
    const element = root();
    const onProgress = vi.fn();
    renderPomodoroUi({
      root: element,
      state: state({ durationSeconds: 1500, remainingSeconds: 1500 }),
      countUp: false,
      activeDurationSeconds: 1500,
      statusText: "En curso",
      onProgress,
    });
    expect(element.querySelector("[data-pomodoro-time]")?.textContent).toBe("25:00");
    expect(element.querySelector("[data-pomodoro-status]")?.textContent).toBe("En curso");
    expect(element.querySelector('[data-pomodoro-phase="focus"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(element.querySelector('[data-pomodoro-phase="short"]')?.getAttribute("aria-pressed")).toBe("false");
    expect((element.querySelector("[data-pomodoro-skip]") as HTMLButtonElement).disabled).toBe(false);
    expect(onProgress).toHaveBeenCalled();
    expect(onProgress.mock.calls[0][0]).toBeGreaterThanOrEqual(0);
  });

  it("muestra horas en fases largas y cuenta ascendente", () => {
    const element = root();
    renderPomodoroUi({
      root: element,
      state: state({ durationSeconds: 5400, remainingSeconds: 5400 }),
      countUp: false,
      activeDurationSeconds: 5400,
      onProgress: () => undefined,
    });
    expect(element.querySelector("[data-pomodoro-time]")?.textContent).toBe("01:30:00");

    renderPomodoroUi({
      root: element,
      state: state({ durationSeconds: 1500, remainingSeconds: 1500 }),
      countUp: true,
      activeDurationSeconds: 1500,
      onProgress: () => undefined,
    });
    expect(element.querySelector("[data-pomodoro-time]")?.textContent).toBe("00:00");
  });

  it("marca pausa y descanso según el estado", () => {
    const element = root();
    renderPomodoroUi({
      root: element,
      state: state({ status: "paused", phase: "short-break", durationSeconds: 300, remainingSeconds: 200 }),
      countUp: true,
      activeDurationSeconds: 300,
      onProgress: () => undefined,
    });
    expect(element.querySelector('[data-pomodoro-phase="short"]')?.getAttribute("aria-pressed")).toBe("true");
    expect((element.querySelector("[data-pomodoro-skip]") as HTMLButtonElement).disabled).toBe(true);
    expect(element.querySelector(".pomodoro-icon-pause")?.hasAttribute("hidden")).toBe(true);
    expect(element.querySelector(".pomodoro-icon-play")?.hasAttribute("hidden")).toBe(false);
    expect(element.querySelector("[data-pomodoro-clock]")?.classList.contains("is-break")).toBe(true);
  });
});
