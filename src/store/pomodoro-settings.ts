/**
 * Preferencias del Pomodoro compartidas por Desktop y Mobile: claves, valores
 * por defecto y acotado. La fase y la vida del temporizador viven en
 * `PomodoroStore`; aquí solo se guardan los ajustes del dispositivo.
 */
export interface PomodoroSettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type PomodoroSettingField = "focus" | "break" | "longBreak" | "sessions";

export const POMODORO_SETTING_KEYS: Record<PomodoroSettingField, string> = {
  focus: "sinnotas-pomodoro-focus",
  break: "sinnotas-pomodoro-break",
  longBreak: "sinnotas-pomodoro-long-break",
  sessions: "sinnotas-pomodoro-sessions",
};

export const POMODORO_SETTING_LIMITS: Record<
  PomodoroSettingField,
  { min: number; max: number; fallback: number }
> = {
  focus: { min: 1, max: 120, fallback: 25 },
  break: { min: 1, max: 60, fallback: 5 },
  longBreak: { min: 1, max: 120, fallback: 15 },
  sessions: { min: 1, max: 12, fallback: 4 },
};

export interface PomodoroSettings {
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
}

/** Acota un valor guardado (o el del formulario) al rango de su campo. */
export function normalizePomodoroSetting(field: PomodoroSettingField, value: unknown): number {
  const { min, max, fallback } = POMODORO_SETTING_LIMITS[field];
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

export function readPomodoroSettings(storage: PomodoroSettingsStorage): PomodoroSettings {
  const read = (field: PomodoroSettingField): number =>
    normalizePomodoroSetting(field, storage.getItem(POMODORO_SETTING_KEYS[field]));
  return {
    focusMinutes: read("focus"),
    breakMinutes: read("break"),
    longBreakMinutes: read("longBreak"),
    sessionsBeforeLongBreak: read("sessions"),
  };
}

/** Guarda un ajuste ya acotado y devuelve el valor final. */
export function writePomodoroSetting(
  storage: PomodoroSettingsStorage,
  field: PomodoroSettingField,
  value: unknown
): number {
  const normalized = normalizePomodoroSetting(field, value);
  storage.setItem(POMODORO_SETTING_KEYS[field], String(normalized));
  return normalized;
}
