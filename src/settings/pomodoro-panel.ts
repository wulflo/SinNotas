/**
 * Subsección «Pomodoro» de Ajustes → Enfoque: duraciones, sesiones antes del
 * descanso largo, contador progresivo, modo de guardado, cabecera, sonido y
 * resplandor.
 *
 * Se extrajo de `desktop.ts` con un `Host` para el estado del temporizador que
 * sigue viviendo en la aplicación.
 */
import { onLanguageChange } from "../i18n";
import { writePomodoroSetting } from "../store/pomodoro-settings";
import {
  FOCUS_SAVE_MODE_STORAGE_KEY,
  normalizeFocusSaveMode,
  readFocusSaveMode,
} from "../store/pomodoro";
import { syncCustomSelect } from "../views/custom-select";
import { migrateSelect } from "../views/custom-select";

export interface PomodoroSettingsView {
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  headbarVisible: boolean;
  soundEnabled: boolean;
  countUp: boolean;
  glowEnabled: boolean;
}

export interface PomodoroPanelHost {
  /** Valores actuales del temporizador. */
  getSettings(): PomodoroSettingsView;
  /** Refleja los cambios en el estado del temporizador. */
  applySettings(changes: Partial<PomodoroSettingsView>): void;
  /** Recalcula la duración visible si el reloj está inactivo. */
  syncIdleDuration(): void;
  /** Repinta la cabecera con el estado actual. */
  renderPomodoro(): void;
  /** Crea/reanuda el AudioContext dentro del gesto del usuario. */
  ensureAudio(): void;
}

let host: PomodoroPanelHost | null = null;

function getHost(): PomodoroPanelHost {
  if (!host) throw new Error("pomodoro-panel: falta configurePomodoroPanel()");
  return host;
}

let pomodoroFocusDurationInput: HTMLSelectElement;
let pomodoroBreakDurationInput: HTMLSelectElement;
let pomodoroLongBreakDurationInput: HTMLSelectElement;
let pomodoroSessionsBeforeLongBreakInput: HTMLSelectElement;
let pomodoroShowHeadbarInput: HTMLInputElement;
let pomodoroSoundInput: HTMLInputElement;
let pomodoroGlowInput: HTMLInputElement | null;
let pomodoroCountUpInput: HTMLInputElement;
let pomodoroFocusSaveModeInput: HTMLSelectElement;

function setupPomodoroSelect(
  select: HTMLSelectElement,
  values: number[],
  suffix: string,
  selectedValue: number
): void {
  select.innerHTML = "";
  const allValues = values.includes(selectedValue) ? values : [...values, selectedValue].sort((a, b) => a - b);
  allValues.forEach((value) => {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = `${value}${suffix}`;
    select.appendChild(option);
  });
  select.value = String(selectedValue);
  syncCustomSelect(select);
}

export function configurePomodoroPanel(next: PomodoroPanelHost): void {
  host = next;
  pomodoroFocusDurationInput = document.getElementById("pomodoro-focus-duration") as HTMLSelectElement;
  pomodoroBreakDurationInput = document.getElementById("pomodoro-break-duration") as HTMLSelectElement;
  pomodoroLongBreakDurationInput = document.getElementById("pomodoro-long-break-duration") as HTMLSelectElement;
  pomodoroSessionsBeforeLongBreakInput = document.getElementById("pomodoro-sessions-before-long-break") as HTMLSelectElement;
  pomodoroShowHeadbarInput = document.getElementById("pomodoro-show-headbar") as HTMLInputElement;
  pomodoroSoundInput = document.getElementById("pomodoro-sound") as HTMLInputElement;
  pomodoroGlowInput = document.getElementById("pomodoro-glow") as HTMLInputElement | null;
  pomodoroCountUpInput = document.getElementById("pomodoro-count-up") as HTMLInputElement;
  pomodoroFocusSaveModeInput = document.getElementById("pomodoro-focus-save-mode") as HTMLSelectElement;

  const settings = next.getSettings();
  pomodoroFocusSaveModeInput.value = readFocusSaveMode();
  syncCustomSelect(pomodoroFocusSaveModeInput);
  setupPomodoroSelect(pomodoroFocusDurationInput, [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 90, 120], " min", settings.focusMinutes);
  setupPomodoroSelect(pomodoroBreakDurationInput, [1, 3, 5, 10, 15, 20, 30, 45, 60], " min", settings.breakMinutes);
  setupPomodoroSelect(pomodoroLongBreakDurationInput, [5, 10, 15, 20, 25, 30, 45, 60, 90, 120], " min", settings.longBreakMinutes);
  setupPomodoroSelect(pomodoroSessionsBeforeLongBreakInput, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "", settings.sessionsBeforeLongBreak);
  pomodoroShowHeadbarInput.checked = settings.headbarVisible;
  pomodoroSoundInput.checked = settings.soundEnabled;
  pomodoroCountUpInput.checked = settings.countUp;

  pomodoroFocusDurationInput.addEventListener("change", () => {
    const value = writePomodoroSetting(localStorage, "focus", pomodoroFocusDurationInput.value);
    getHost().applySettings({ focusMinutes: value });
    pomodoroFocusDurationInput.value = String(value);
    getHost().syncIdleDuration();
  });

  pomodoroBreakDurationInput.addEventListener("change", () => {
    const value = writePomodoroSetting(localStorage, "break", pomodoroBreakDurationInput.value);
    getHost().applySettings({ breakMinutes: value });
    pomodoroBreakDurationInput.value = String(value);
    getHost().syncIdleDuration();
  });

  pomodoroLongBreakDurationInput.addEventListener("change", () => {
    const value = writePomodoroSetting(localStorage, "longBreak", pomodoroLongBreakDurationInput.value);
    getHost().applySettings({ longBreakMinutes: value });
    pomodoroLongBreakDurationInput.value = String(value);
    getHost().syncIdleDuration();
  });

  pomodoroSessionsBeforeLongBreakInput.addEventListener("change", () => {
    const value = writePomodoroSetting(
      localStorage,
      "sessions",
      pomodoroSessionsBeforeLongBreakInput.value
    );
    getHost().applySettings({ sessionsBeforeLongBreak: value });
    pomodoroSessionsBeforeLongBreakInput.value = String(value);
  });

  pomodoroShowHeadbarInput.addEventListener("change", () => {
    const headbarVisible = pomodoroShowHeadbarInput.checked;
    getHost().applySettings({ headbarVisible });
    localStorage.setItem("sinnotas-pomodoro-headbar", String(headbarVisible));
    getHost().renderPomodoro();
  });

  pomodoroSoundInput.addEventListener("change", () => {
    const soundEnabled = pomodoroSoundInput.checked;
    const changes: Partial<PomodoroSettingsView> = { soundEnabled };
    localStorage.setItem("sinnotas-pomodoro-sound", String(soundEnabled));
    if (pomodoroGlowInput) {
      changes.glowEnabled = pomodoroGlowInput.checked;
      localStorage.setItem("sinnotas-pomodoro-glow", String(changes.glowEnabled));
    }
    getHost().applySettings(changes);
    // Crear/reanudar el contexto dentro del gesto del usuario evita que el
    // primer aviso quede bloqueado por la política de autoplay del WebView.
    if (soundEnabled) getHost().ensureAudio();
  });

  pomodoroCountUpInput.addEventListener("change", () => {
    const countUp = pomodoroCountUpInput.checked;
    getHost().applySettings({ countUp });
    localStorage.setItem("sinnotas-pomodoro-count-up", String(countUp));
    getHost().renderPomodoro();
  });

  pomodoroFocusSaveModeInput.addEventListener("change", () => {
    const mode = normalizeFocusSaveMode(pomodoroFocusSaveModeInput.value);
    pomodoroFocusSaveModeInput.value = mode;
    localStorage.setItem(FOCUS_SAVE_MODE_STORAGE_KEY, mode);
    syncCustomSelect(pomodoroFocusSaveModeInput);
  });

  [
    pomodoroFocusDurationInput,
    pomodoroBreakDurationInput,
    pomodoroLongBreakDurationInput,
    pomodoroSessionsBeforeLongBreakInput,
    pomodoroFocusSaveModeInput,
  ].forEach((select) => migrateSelect(select));

  onLanguageChange(() => {
    syncCustomSelect(pomodoroFocusSaveModeInput);
  });
}
