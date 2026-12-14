/**
 * Transiciones puras del Pomodoro de Mobile: duración de cada fase y decisión
 * del siguiente descanso. Separadas de la clase para poder probarlas sin DOM
 * ni temporizadores (mismo patrón que `scheduler.ts` en FSRS).
 */
import type { PomodoroState } from "../editor/pomodoro-state";

export interface PomodoroDurations {
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
}

/** Segundos de una fase según su duración configurada (mínimo 1 s). */
export function phaseDurationSeconds(
  phase: PomodoroState["phase"],
  durations: PomodoroDurations
): number {
  const minutes =
    phase === "focus"
      ? durations.focusMinutes
      : phase === "long-break"
        ? durations.longBreakMinutes
        : durations.breakMinutes;
  return Math.max(1, Math.round((Number.isFinite(minutes) ? minutes : 0) * 60));
}

/**
 * Descanso que toca tras completar un enfoque. `sessionIndexAfter` es el
 * índice de sesión ya incrementado; el descanso es largo cada N sesiones.
 */
export function nextBreakPhase(
  sessionIndexAfter: number,
  durations: PomodoroDurations
): { phase: "short-break" | "long-break"; durationSeconds: number; isLong: boolean } {
  const sessions = Math.max(1, Math.floor(durations.sessionsBeforeLongBreak));
  const isLong = sessionIndexAfter > 0 && sessionIndexAfter % sessions === 0;
  const phase = isLong ? "long-break" : "short-break";
  return { phase, durationSeconds: phaseDurationSeconds(phase, durations), isLong };
}
