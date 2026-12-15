/**
 * Vencimiento de tareas: parseo de fechas, urgencia y tinte. Extraído de
 * `desktop.ts` para poder probarlo sin DOM.
 */
import { currentLanguage } from "../i18n";

/** Inicio del día local. */
export function localDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** `YYYY-MM-DD...`, ISO o cualquier fecha parseable; `null` si no lo es. */
export function parseTaskDueDateValue(value: string): Date | null {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    const date = new Date(
      Number(dateOnly[1]),
      Number(dateOnly[2]) - 1,
      Number(dateOnly[3])
    );
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return localDayStart(new Date(timestamp));
}

/** Urgencia 0-1: 1 vencida o para hoy, 0 a partir de 21 días. */
export function taskDueUrgency(value: string, now: Date = new Date()): number {
  const due = parseTaskDueDateValue(value);
  if (!due) return 0;
  const days = Math.round((due.getTime() - localDayStart(now).getTime()) / 86_400_000);
  return Math.max(0, Math.min(1, 1 - days / 21));
}

export interface TaskDueTint {
  surface: number;
  text: number;
  border: number;
}

/** Porcentajes de tinte para el chip de vencimiento. */
export function taskDueTint(urgency: number): TaskDueTint {
  const bounded = Math.max(0, Math.min(1, Number.isFinite(urgency) ? urgency : 0));
  return {
    surface: Math.round(bounded * 10),
    text: Math.round(bounded * 22),
    border: Math.round(35 + bounded * 55),
  };
}

/** Fecha corta en el idioma de la interfaz; si no se puede parsear, el original. */
export function formatTaskDueDate(value: string, now: Date = new Date()): string {
  const due = parseTaskDueDateValue(value);
  if (!due) return value;
  return due.toLocaleDateString(currentLanguage(), {
    day: "numeric",
    month: "short",
    ...(due.getFullYear() === now.getFullYear() ? {} : { year: "2-digit" as const }),
  });
}

/** Valor `YYYY-MM-DD` para un `<input type="date">` a partir de una fecha ISO. */
export function taskDueDateInputValue(value?: string): string {
  return value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
}
