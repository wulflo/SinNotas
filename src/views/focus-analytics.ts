import type { FocusLogEvent } from "../store/focus-log";

export interface FocusAnalytics {
  totalSeconds: number;
  sessions: number;
  minutesToday: number;
  minutesThisWeek: number;
  minutesThisMonth: number;
  minutesThisYear: number;
  /** Hora local con más minutos de enfoque. */
  peakHour: number | null;
  /** Día de la semana (0=domingo…6=sábado) con más minutos. */
  busiestWeekday: number | null;
  /** Días consecutivos con enfoque hasta hoy (o ayer). */
  currentStreak: number;
  /** Minutos por día de semana para gráficas. */
  weekdayMinutes: number[];
  /** Minutos por mes del año actual para gráficas. */
  monthMinutes: number[];
  /** Minutos por hora local para gráficas. */
  hourMinutes: number[];
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function bestKey(counts: Map<number, number>): number | null {
  let best: number | null = null;
  let bestCount = -1;
  for (const [key, count] of counts) {
    if (count > bestCount || (count === bestCount && best !== null && key < best)) {
      best = key;
      bestCount = count;
    }
  }
  return best;
}

export function buildFocusAnalytics(
  entries: readonly FocusLogEvent[],
  now: Date = new Date()
): FocusAnalytics {
  const activeDays = new Set<string>();
  const hourMinutes = new Map<number, number>();
  const weekdayMinutes = new Map<number, number>();
  const monthMinutes = new Map<number, number>();
  const todayKey = dateKey(now);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  // Lunes = inicio de semana.
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  const weekKey = dateKey(monday);
  const monthKey = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;

  let totalSeconds = 0;
  let minutesToday = 0;
  let minutesThisWeek = 0;
  let minutesThisMonth = 0;
  let minutesThisYear = 0;

  for (const entry of entries) {
    const at = new Date(entry.at);
    if (Number.isNaN(at.getTime())) continue;
    const minutes = entry.seconds / 60;
    totalSeconds += entry.seconds;
    activeDays.add(entry.date);
    const hour = at.getHours();
    hourMinutes.set(hour, (hourMinutes.get(hour) ?? 0) + minutes);
    const weekday = at.getDay();
    weekdayMinutes.set(weekday, (weekdayMinutes.get(weekday) ?? 0) + minutes);
    if (at.getFullYear() === currentYear) {
      const month = at.getMonth() + 1;
      monthMinutes.set(month, (monthMinutes.get(month) ?? 0) + minutes);
    }
    if (entry.date === todayKey) minutesToday += minutes;
    if (entry.date >= weekKey && entry.date <= todayKey) minutesThisWeek += minutes;
    if (entry.date.startsWith(monthKey)) minutesThisMonth += minutes;
    if (entry.date.startsWith(String(currentYear))) minutesThisYear += minutes;
  }

  let cursor = activeDays.has(todayKey) ? new Date(now) : addDays(now, -1);
  let currentStreak = 0;
  while (activeDays.has(dateKey(cursor))) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  const round = (value: number) => Math.round(value);
  return {
    totalSeconds,
    sessions: entries.length,
    minutesToday: round(minutesToday),
    minutesThisWeek: round(minutesThisWeek),
    minutesThisMonth: round(minutesThisMonth),
    minutesThisYear: round(minutesThisYear),
    peakHour: bestKey(hourMinutes),
    busiestWeekday: bestKey(weekdayMinutes),
    currentStreak,
    weekdayMinutes: Array.from({ length: 7 }, (_value, index) => weekdayMinutes.get(index) ?? 0),
    monthMinutes: Array.from({ length: 12 }, (_value, index) => monthMinutes.get(index + 1) ?? 0),
    hourMinutes: Array.from({ length: 24 }, (_value, index) => hourMinutes.get(index) ?? 0),
  };
}
