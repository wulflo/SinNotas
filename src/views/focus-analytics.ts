import type { FocusStatsDay } from "../editor/pomodoro-stats";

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

function parseLocalDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return dateKey(date) === value ? date : null;
}

export function buildFocusAnalytics(
  entries: readonly FocusStatsDay[],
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
  let sessions = 0;
  let minutesToday = 0;
  let minutesThisWeek = 0;
  let minutesThisMonth = 0;
  let minutesThisYear = 0;

  for (const day of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
    const parsed = parseLocalDay(day.date);
    if (!parsed || parsed > now) continue;
    const daySeconds = day.hours.reduce((sum, seconds) => sum + Math.max(0, seconds), 0);
    totalSeconds += daySeconds;
    sessions += Math.max(0, day.completedSessions);
    if (daySeconds <= 0 && day.completedSessions <= 0) {
      // `focus-stats.txt` agrega por día; una sesión sin segundos no marca día activo si no hay enfoque.
    }
    if (daySeconds > 0) activeDays.add(day.date);
    const weekday = parsed.getDay();
    const dayMinutes = daySeconds / 60;
    weekdayMinutes.set(weekday, (weekdayMinutes.get(weekday) ?? 0) + dayMinutes);
    if (parsed.getFullYear() === currentYear) {
      const month = parsed.getMonth() + 1;
      monthMinutes.set(month, (monthMinutes.get(month) ?? 0) + dayMinutes);
    }
    if (day.date === todayKey) minutesToday += dayMinutes;
    if (day.date >= weekKey && day.date <= todayKey) minutesThisWeek += dayMinutes;
    if (day.date.startsWith(monthKey)) minutesThisMonth += dayMinutes;
    if (day.date.startsWith(String(currentYear))) minutesThisYear += dayMinutes;
    // 24 bins por hora local; `focus-stats.txt` ya agrega por día/dispositivo.
    for (let hour = 0; hour < day.hours.length; hour += 1) {
      const seconds = Math.max(0, day.hours[hour]);
      if (seconds <= 0) continue;
      hourMinutes.set(hour, (hourMinutes.get(hour) ?? 0) + seconds / 60);
    }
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
    sessions,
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
