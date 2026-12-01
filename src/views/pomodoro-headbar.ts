export type PomodoroHeadbarState = "idle" | "paused" | "complete";

export interface PomodoroHeadbarStateInput {
  isRunning: boolean;
  isPaused: boolean;
  isCountUp: boolean;
  mode: "focus" | "break";
  focusCompleted: boolean;
}

/**
 * Estado del icono del Pomodoro en la topbar. La pausa manda sobre el resto;
 * el verde solo aparece en el descanso que sigue a un enfoque regresivo
 * completado (en progresivo no hay fases que hayan «cumplido un ciclo»).
 */
export function pomodoroHeadbarState(input: PomodoroHeadbarStateInput): PomodoroHeadbarState {
  if (!input.isRunning && input.isPaused) return "paused";
  if (!input.isCountUp && input.mode === "break" && input.focusCompleted) return "complete";
  return "idle";
}
