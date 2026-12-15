/**
 * Modelo compartido del calendario de diarios (Desktop y Mobile): etiqueta del
 * mes y rejilla de 42 días que empieza en lunes.
 */
import { localDateKey } from "../editor/local-date";

export interface JournalCalendarDay {
  date: Date;
  dateKey: string;
  /** Pertenece al mes mostrado (los días de fuera van deshabilitados). */
  inMonth: boolean;
  isToday: boolean;
  hasJournal: boolean;
}

export const JOURNAL_WEEKDAY_KEYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

/** «noviembre 2026» en español; el resto de idiomas usa el formato nativo. */
export function journalMonthLabel(month: Date, language: string): string {
  const label = month.toLocaleDateString(language, { month: "long", year: "numeric" });
  if (language !== "es") return label;
  // es devuelve "noviembre de 2026"; el calendario solo necesita "noviembre 2026".
  const compact = label.replace(/\s+de\s+/i, " ");
  return compact.charAt(0).toLowerCase() + compact.slice(1);
}

/** 42 celdas desde el lunes anterior al día 1 del mes. */
export function buildJournalCalendarDays(
  month: Date,
  existingDates: ReadonlySet<string>,
  today: string = localDateKey()
): JournalCalendarDay[] {
  const firstOfMonth = new Date(month.getFullYear(), month.getMonth(), 1);
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const firstCalendarDay = new Date(
    firstOfMonth.getFullYear(),
    firstOfMonth.getMonth(),
    1 - mondayOffset
  );
  return Array.from({ length: 42 }, (_value, index) => {
    const date = new Date(
      firstCalendarDay.getFullYear(),
      firstCalendarDay.getMonth(),
      firstCalendarDay.getDate() + index
    );
    const dateKey = localDateKey(date);
    return {
      date,
      dateKey,
      inMonth: date.getMonth() === month.getMonth(),
      isToday: dateKey === today,
      hasJournal: existingDates.has(dateKey),
    };
  });
}
