// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configurePomodoroPanel, type PomodoroPanelHost } from "./pomodoro-panel";

const host = {
  getSettings: vi.fn(() => ({
    focusMinutes: 25,
    breakMinutes: 5,
    longBreakMinutes: 15,
    sessionsBeforeLongBreak: 4,
    headbarVisible: true,
    soundEnabled: true,
    countUp: false,
    glowEnabled: true,
  })),
  applySettings: vi.fn(),
  syncIdleDuration: vi.fn(),
  renderPomodoro: vi.fn(),
  ensureAudio: vi.fn(),
};

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = `
    <select id="pomodoro-focus-duration"></select>
    <select id="pomodoro-break-duration"></select>
    <select id="pomodoro-long-break-duration"></select>
    <select id="pomodoro-sessions-before-long-break"></select>
    <input type="checkbox" id="pomodoro-show-headbar" />
    <input type="checkbox" id="pomodoro-sound" />
    <input type="checkbox" id="pomodoro-glow" checked />
    <input type="checkbox" id="pomodoro-count-up" />
    <select id="pomodoro-focus-save-mode">
      <option value="on-complete">Solo al completar</option>
      <option value="continuous">Continuo</option>
    </select>
  `;
  configurePomodoroPanel(host as unknown as PomodoroPanelHost);
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("subsección Pomodoro", () => {
  it("rellena los selectores con el valor actual", () => {
    const focus = document.getElementById("pomodoro-focus-duration") as HTMLSelectElement;
    expect(focus.options.length).toBeGreaterThan(5);
    expect(focus.value).toBe("25");
    expect((document.getElementById("pomodoro-show-headbar") as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById("pomodoro-count-up") as HTMLInputElement).checked).toBe(false);
  });

  it("guarda el cambio de duración y lo refleja en el temporizador", () => {
    const focus = document.getElementById("pomodoro-focus-duration") as HTMLSelectElement;
    focus.value = "50";
    focus.dispatchEvent(new Event("change"));
    expect(host.applySettings).toHaveBeenCalledWith({ focusMinutes: 50 });
    expect(host.syncIdleDuration).toHaveBeenCalled();
    expect(localStorage.getItem("sinnotas-pomodoro-focus")).toBe("50");
  });

  it("el sonido aplica su estado (y el resplandor) y reanuda el audio", () => {
    const sound = document.getElementById("pomodoro-sound") as HTMLInputElement;
    sound.checked = false;
    sound.dispatchEvent(new Event("change"));
    expect(host.applySettings).toHaveBeenCalledWith(
      expect.objectContaining({ soundEnabled: false, glowEnabled: true })
    );
    expect(host.ensureAudio).not.toHaveBeenCalled();

    sound.checked = true;
    sound.dispatchEvent(new Event("change"));
    expect(host.ensureAudio).toHaveBeenCalled();
  });

  it("el contador progresivo repinta la cabecera", () => {
    const countUp = document.getElementById("pomodoro-count-up") as HTMLInputElement;
    countUp.checked = true;
    countUp.dispatchEvent(new Event("change"));
    expect(host.applySettings).toHaveBeenCalledWith({ countUp: true });
    expect(host.renderPomodoro).toHaveBeenCalled();
  });

  it("el modo de guardado se normaliza y persiste", () => {
    const mode = document.getElementById("pomodoro-focus-save-mode") as HTMLSelectElement;
    mode.value = "continuous";
    mode.dispatchEvent(new Event("change"));
    expect(localStorage.getItem("sinnotas-pomodoro-focus-save-mode")).toBe("continuous");
  });
});
