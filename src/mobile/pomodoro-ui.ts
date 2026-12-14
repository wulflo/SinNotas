/**
 * Pintado del reloj y controles del Pomodoro en Mobile. Extraído de
 * `review-app.ts`: recibe el estado compartido y no posee temporizadores.
 */
import {
  formatPomodoroClock,
  pomodoroProgress,
  pomodoroRemainingSeconds,
  type PomodoroState,
} from "../editor/pomodoro-state";
import { buildPomodoroBeads, renderPomodoroBeads } from "../views/pomodoro-beads";

export interface PomodoroUiOptions {
  root: ParentNode;
  state: PomodoroState;
  countUp: boolean;
  /** Duración de la fase cuando el estado no la trae. */
  activeDurationSeconds: number;
  statusText?: string;
  /** Progreso 0-1 para la cinta lateral. */
  onProgress(progress: number): void;
}

/** Recoloca las cuentas si la píldora cambió de tamaño. */
function layoutBeads(clock: HTMLElement): void {
  const beads = clock.querySelector<HTMLElement>(".pomodoro-beads");
  if (!beads) return;
  const width = Math.round(clock.clientWidth);
  const height = Math.round(clock.clientHeight);
  if (width <= 0 || height <= 0) return;
  const layout = `${width}x${height}`;
  if (beads.dataset.layout === layout) return;
  beads.dataset.layout = layout;
  buildPomodoroBeads(beads, width, height);
}

/** Fuente única (estado compartido) para reloj, arco y cinta. */
export function renderPomodoroUi(options: PomodoroUiOptions): void {
  const { root, state } = options;
  const total = Math.max(1, state.durationSeconds || options.activeDurationSeconds);
  const remaining = pomodoroRemainingSeconds(state);
  const progress = pomodoroProgress(state);
  const elapsed = Math.max(0, Math.min(total, total - remaining));
  const displayed = options.countUp ? elapsed : remaining;
  const time = formatPomodoroClock(displayed, options.countUp, total >= 3600);

  const clock = root.querySelector<HTMLElement>("[data-pomodoro-clock]");
  if (clock) {
    clock.style.setProperty("--pomodoro-progress", String(progress * 100));
    layoutBeads(clock);
    renderPomodoroBeads(clock.querySelector<HTMLElement>(".pomodoro-beads"), progress);
    clock.classList.toggle("is-break", state.phase !== "focus");
  }
  const timeEl = root.querySelector<HTMLElement>("[data-pomodoro-time]");
  if (timeEl) timeEl.textContent = time;
  const statusEl = root.querySelector<HTMLElement>("[data-pomodoro-status]");
  if (statusEl && options.statusText) statusEl.textContent = options.statusText;

  const toggle = root.querySelector<HTMLButtonElement>("[data-pomodoro-toggle]");
  if (toggle) {
    const running = state.status === "running";
    toggle.querySelector(".pomodoro-icon-play")?.toggleAttribute("hidden", running);
    toggle.querySelector(".pomodoro-icon-pause")?.toggleAttribute("hidden", !running);
  }
  const inFocus = state.phase === "focus";
  root.querySelectorAll<HTMLButtonElement>("[data-pomodoro-phase]").forEach((button) => {
    const phase = button.dataset.pomodoroPhase;
    button.setAttribute(
      "aria-pressed",
      String(
        phase === "focus"
          ? inFocus
          : phase === "short"
            ? state.phase === "short-break"
            : state.phase === "long-break"
      )
    );
  });
  const skip = root.querySelector<HTMLButtonElement>("[data-pomodoro-skip]");
  if (skip) skip.disabled = options.countUp;

  options.onProgress(progress);
}
