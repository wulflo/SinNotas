/**
 * Panel del Pomodoro en Mobile: reloj, controles, ajustes de duración y
 * preferencias. Extraído de `review-app.ts`; el estado vive en el store.
 */
import type { PomodoroState } from "../editor/pomodoro-state";
import { translate } from "../i18n";
import type { FocusSaveMode } from "../store/pomodoro";
import type { PomodoroSettingField } from "../store/pomodoro-settings";
import { buildPomodoroBeads } from "../views/pomodoro-beads";
import { migrateSelect, syncCustomSelect } from "../views/custom-select";
import { MOBILE_ICONS } from "./mobile-icons";
import type { PomodoroDurations } from "./pomodoro-transitions";

export interface PomodoroPanelHost {
  getDurations(): PomodoroDurations;
  /** Persiste una duración y devuelve el valor acotado. */
  writeDuration(field: PomodoroSettingField, value: number): number;
  isTimerRunning(): boolean;
  getPhase(): PomodoroState["phase"];
  preparePhase(phase: PomodoroState["phase"]): void;
  toggle(): void;
  skip(): void;
  reset(): void;
  getSaveMode(): FocusSaveMode;
  setSaveMode(mode: FocusSaveMode): void;
  isCountUp(): boolean;
  setCountUp(value: boolean): void;
  isGlow(): boolean;
  setGlow(value: boolean): void;
  isSound(): boolean;
  setSound(value: boolean): void;
  updateUi(statusText?: string): void;
  loadState(): Promise<void>;
}

export function renderPomodoroPanel(panel: HTMLElement, host: PomodoroPanelHost): void {
  const clock = document.createElement("div");
  clock.className = "mobile-pomodoro-clock";
  clock.dataset.pomodoroClock = "";
  clock.style.setProperty("--pomodoro-progress", "0");
  const beads = document.createElement("div");
  beads.className = "pomodoro-beads mobile-pomodoro-beads";
  buildPomodoroBeads(beads);
  const time = document.createElement("strong");
  time.className = "mobile-pomodoro-time";
  time.dataset.pomodoroTime = "";
  clock.append(beads, time);

  // Seis controles, solo icono + aria-label/title, en `.mobile-pomodoro-row`.
  const controls = document.createElement("div");
  controls.className = "mobile-pomodoro-controls";
  const actionsRow = document.createElement("div");
  actionsRow.className = "mobile-pomodoro-row";
  const modesRow = document.createElement("div");
  modesRow.className = "mobile-pomodoro-row";

  const iconButton = (
    className: string,
    label: string,
    icon: string,
    onClick: () => void
  ): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.setAttribute("aria-label", label);
    button.title = label;
    // `icon` siempre es un SVG propio de MOBILE_ICONS.* (sin datos del usuario)
    button.innerHTML = icon || MOBILE_ICONS.focus;
    button.addEventListener("click", onClick);
    return button;
  };

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "mobile-primary mobile-pomodoro-toggle";
  toggle.dataset.pomodoroToggle = "";
  toggle.setAttribute("aria-label", translate("Iniciar"));
  toggle.title = translate("Iniciar");
  toggle.innerHTML = `${MOBILE_ICONS.play.replace("<svg ", '<svg class="pomodoro-icon-play" ')}${MOBILE_ICONS.pause.replace("<svg ", '<svg class="pomodoro-icon-pause" ')}`;
  toggle.querySelector(".pomodoro-icon-pause")?.setAttribute("hidden", "");
  toggle.addEventListener("click", () => host.toggle());

  const reset = iconButton("mobile-secondary", translate("Reiniciar"), MOBILE_ICONS.reset, () =>
    host.reset()
  );

  const skip = iconButton("mobile-secondary", translate("Saltar fase"), MOBILE_ICONS.skip, () =>
    host.skip()
  );
  skip.dataset.pomodoroSkip = "";

  actionsRow.append(toggle, reset, skip);

  ([
    ["focus", translate("Enfoque"), MOBILE_ICONS.focus],
    ["short", translate("Descanso corto"), MOBILE_ICONS.shortBreak],
    ["long", translate("Descanso largo"), MOBILE_ICONS.longBreak],
  ] as const).forEach(([phase, label, icon]) => {
    const button = iconButton("mobile-secondary", label, icon, () => {
      const next: PomodoroState["phase"] =
        phase === "focus" ? "focus" : phase === "short" ? "short-break" : "long-break";
      host.preparePhase(next);
    });
    button.dataset.pomodoroPhase = phase;
    button.setAttribute("aria-pressed", "false");
    modesRow.appendChild(button);
  });

  controls.append(actionsRow, modesRow);

  const durations = host.getDurations();
  const settings = document.createElement("div");
  settings.className = "mobile-pomodoro-settings";
  ([
    ["focus", translate("Duración del enfoque (min)"), durations.focusMinutes, 5, 120],
    ["break", translate("Descanso corto (min)"), durations.breakMinutes, 1, 60],
    ["longBreak", translate("Descanso largo (min)"), durations.longBreakMinutes, 5, 120],
    ["sessions", translate("Sesiones antes del descanso largo"), durations.sessionsBeforeLongBreak, 1, 12],
  ] as const).forEach(([key, label, current, min, max]) => {
    const row = document.createElement("label");
    row.className = "mobile-pomodoro-field";
    const span = document.createElement("span");
    span.textContent = label;
    const input = document.createElement("input");
    input.type = "number";
    input.min = String(min);
    input.max = String(max);
    input.value = String(current);
    input.addEventListener("change", () => {
      const value = Math.max(min, Math.min(max, Number(input.value) || min));
      host.writeDuration(key, value);
      if (!host.isTimerRunning()) host.preparePhase(host.getPhase());
    });
    row.append(span, input);
    settings.appendChild(row);
  });

  const saveModeRow = document.createElement("label");
  saveModeRow.className = "mobile-pomodoro-field mobile-pomodoro-save-mode";
  const saveModeLabel = document.createElement("span");
  saveModeLabel.textContent = translate("Guardar el progreso de enfoque");
  const saveModeSelect = document.createElement("select");
  ([
    ["on-complete", translate("Solo al completar la etapa")],
    ["continuous", translate("Continuo (al pausar)")],
  ] as const).forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    saveModeSelect.appendChild(option);
  });
  saveModeSelect.value = host.getSaveMode();
  saveModeSelect.addEventListener("change", () => {
    host.setSaveMode(saveModeSelect.value === "continuous" ? "continuous" : "on-complete");
    saveModeSelect.value = host.getSaveMode();
    syncCustomSelect(saveModeSelect);
  });
  saveModeRow.append(saveModeLabel, saveModeSelect);
  settings.appendChild(saveModeRow);
  // `migrateSelect` necesita que el select ya esté en el DOM para insertar
  // el botón hermano; si se llama antes, deja el `<select>` nativo visible.
  migrateSelect(saveModeSelect);
  syncCustomSelect(saveModeSelect);

  const saveModeHelp = document.createElement("p");
  saveModeHelp.className = "mobile-section-empty";
  saveModeHelp.textContent = translate(
    "En este modo, el foco parcial no se guarda si cierras la app o saltas antes de terminar."
  );
  settings.appendChild(saveModeHelp);

  const checks = document.createElement("div");
  checks.className = "mobile-pomodoro-checks";
  const addCheck = (
    label: string,
    checked: boolean,
    onChange: (value: boolean) => void
  ): void => {
    const row = document.createElement("label");
    row.className = "mobile-pomodoro-check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = checked;
    input.addEventListener("change", () => onChange(input.checked));
    const text = document.createElement("span");
    text.textContent = label;
    row.append(input, text);
    checks.appendChild(row);
  };
  addCheck(translate("Contador progresivo"), host.isCountUp(), (value) => host.setCountUp(value));
  addCheck(translate("Glow al terminar"), host.isGlow(), (value) => host.setGlow(value));
  addCheck(translate("Sonido al terminar"), host.isSound(), (value) => host.setSound(value));

  const status = document.createElement("p");
  status.className = "mobile-section-empty";
  status.dataset.pomodoroStatus = "";
  // Sin título propio: la píldora de la topbar ya dice «Pomodoro».
  panel.append(clock, controls, settings, checks, status);
  void host.loadState().then(() => host.updateUi(translate("Listo para empezar.")));
  host.updateUi(translate("Listo para empezar."));
}
