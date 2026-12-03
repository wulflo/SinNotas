import type { ReviewProgressEvent } from "../store/review-progress";
import type { ReviewStatsDay } from "../editor/review-stats";

/** Estadísticas derivadas del diario de repasos, sin tocar el texto de notas. */
export interface ReviewAnalytics {
  /** Repasos aplicados (los deshechos no cuentan). */
  totalReviews: number;
  /** Repasos aplicados del día de `now`. */
  reviewsToday: number;
  /** Días consecutivos que llegan hasta hoy (o hasta ayer si hoy aún no hay). */
  currentStreak: number;
  /** Racha consecutiva más larga del diario. */
  longestStreak: number;
  /** Racha consecutiva más corta (1 = día aislado; 0 = sin repasos). */
  shortestStreak: number;
  /** Día de la semana (0=domingo…6=sábado) con más repasos. */
  busiestWeekday: number | null;
  /** Día de la semana con menos repasos dentro de los días con actividad. */
  quietestWeekday: number | null;
  /** Mes (1–12) con más repasos del año pedido. */
  busiestMonth: number | null;
  /** Hora local (0–23) con más repasos. */
  peakHour: number | null;
  /** Días distintos con repasos en los últimos 30 días. */
  activeDays30: number;
  /** Conteos por día de semana (0=domingo…6=sábado) para gráficas. */
  weekdayCounts: number[];
  /** Conteos por mes (1–12) del año pedido para gráficas. */
  monthCounts: number[];
  /** Conteos por hora local (0–23) para gráficas. */
  hourCounts: number[];
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function parseDay(date: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return localDateKey(parsed) === date ? parsed : null;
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

function worstKey(counts: Map<number, number>): number | null {
  let worst: number | null = null;
  let worstCount = Infinity;
  for (const [key, count] of counts) {
    if (count < worstCount || (count === worstCount && worst !== null && key < worst)) {
      worst = key;
      worstCount = count;
    }
  }
  return worst;
}

/**
 * Calcula las rachas de días con repasos aplicados. Los eventos deshechos se
 * ignoran; un mismo día con varios repasos cuenta una sola vez.
 */
export function buildReviewAnalytics(
  entries: readonly Pick<ReviewProgressEvent, "date" | "at" | "state">[],
  now: Date = new Date(),
  year: number = now.getFullYear()
): ReviewAnalytics {
  const days = new Set<string>();
  const weekdayCounts = new Map<number, number>();
  const monthCounts = new Map<number, number>();
  const hourCounts = new Map<number, number>();
  const todayKey = localDateKey(now);
  let reviewsToday = 0;

  for (const entry of entries) {
    if (entry.state !== "applied") continue;
    const day = parseDay(entry.date);
    // Compara por día local, no `day(noon) > now` (antes de mediodía contaba falso futuro).
    if (!day || entry.date > todayKey) continue;
    days.add(entry.date);
    if (entry.date === todayKey) reviewsToday += 1;
    const weekday = day.getDay();
    weekdayCounts.set(weekday, (weekdayCounts.get(weekday) ?? 0) + 1);
    if (day.getFullYear() === year) {
      const month = day.getMonth() + 1;
      monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
    }
    const at = new Date(entry.at);
    if (!Number.isNaN(at.getTime())) {
      const hour = at.getHours();
      hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
    }
  }

  const sortedDays = [...days].sort();
  let longestStreak = 0;
  let shortestStreak = 0;
  if (sortedDays.length > 0) {
    let run = 1;
    for (let index = 1; index < sortedDays.length; index += 1) {
      const previous = parseDay(sortedDays[index - 1])!;
      const current = parseDay(sortedDays[index])!;
      if (localDateKey(addDays(previous, 1)) === localDateKey(current)) {
        run += 1;
      } else {
        longestStreak = Math.max(longestStreak, run);
        shortestStreak = shortestStreak === 0 ? run : Math.min(shortestStreak, run);
        run = 1;
      }
    }
    longestStreak = Math.max(longestStreak, run);
    shortestStreak = shortestStreak === 0 ? run : Math.min(shortestStreak, run);
  }

  const today = localDateKey(now);
  let cursor = days.has(today) ? new Date(now) : addDays(now, -1);
  let currentStreak = 0;
  while (days.has(localDateKey(cursor))) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  const since = addDays(now, -29);
  const sinceKey = localDateKey(since);
  const activeDays30 = sortedDays.filter((day) => day >= sinceKey && day <= today).length;

  return {
    totalReviews: [...weekdayCounts.values()].reduce((sum, count) => sum + count, 0),
    reviewsToday,
    currentStreak,
    longestStreak,
    shortestStreak,
    busiestWeekday: bestKey(weekdayCounts),
    quietestWeekday: worstKey(weekdayCounts),
    busiestMonth: bestKey(monthCounts),
    peakHour: bestKey(hourCounts),
    activeDays30,
    weekdayCounts: Array.from({ length: 7 }, (_value, index) => weekdayCounts.get(index) ?? 0),
    monthCounts: Array.from({ length: 12 }, (_value, index) => monthCounts.get(index + 1) ?? 0),
    hourCounts: Array.from({ length: 24 }, (_value, index) => hourCounts.get(index) ?? 0),
  };
}

/** Neto de un día en las stats anónimas, hora a hora (`applied − undone`). */
export function statsDayNet(day: Pick<ReviewStatsDay, "hours">): number {
  return day.hours.reduce((total, hour) => total + Math.max(0, hour.applied - hour.undone), 0);
}

/** Referencia temporal de un año: ahora para el actual, su último día si no. */
export function statsReferenceForYear(year: number, now: Date = new Date()): Date {
  return year === now.getFullYear() ? now : new Date(year, 11, 31, 23, 59, 59, 999);
}

/**
 * Analíticas a partir de los contadores anónimos (`review-stats.txt`). A
 * diferencia de `buildReviewAnalytics(entries)`, no necesita el ring: el neto
 * `applied − undone` ya está agregado por fecha, hora y dispositivo.
 */
export function buildReviewAnalyticsFromStats(
  counters: readonly ReviewStatsDay[],
  reference: Date = new Date(),
  year: number = reference.getFullYear()
): ReviewAnalytics {
  const days = new Set<string>();
  const weekdayCounts = new Map<number, number>();
  const monthCounts = new Map<number, number>();
  const hourCounts = new Map<number, number>();
  const todayKey = localDateKey(reference);
  let reviewsToday = 0;
  let totalReviews = 0;

  for (const counter of counters) {
    const day = parseDay(counter.date);
    // Compara por día local; no reinterpreta horas UTC ni descarta hoy antes de mediodía.
    if (!day || counter.date > todayKey) continue;
    for (let hour = 0; hour < counter.hours.length; hour += 1) {
      const bin = counter.hours[hour];
      if (!bin) continue;
      const net = Math.max(0, bin.applied - bin.undone);
      if (net === 0) continue;
      totalReviews += net;
      days.add(counter.date);
      if (counter.date === todayKey) reviewsToday += net;
      const weekday = day.getDay();
      weekdayCounts.set(weekday, (weekdayCounts.get(weekday) ?? 0) + net);
      if (day.getFullYear() === year) {
        const month = day.getMonth() + 1;
        monthCounts.set(month, (monthCounts.get(month) ?? 0) + net);
      }
      hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + net);
    }
  }

  const sortedDays = [...days].sort();
  let longestStreak = 0;
  let shortestStreak = 0;
  if (sortedDays.length > 0) {
    let run = 1;
    for (let index = 1; index < sortedDays.length; index += 1) {
      const previous = parseDay(sortedDays[index - 1])!;
      const current = parseDay(sortedDays[index])!;
      if (localDateKey(addDays(previous, 1)) === localDateKey(current)) {
        run += 1;
      } else {
        longestStreak = Math.max(longestStreak, run);
        shortestStreak = shortestStreak === 0 ? run : Math.min(shortestStreak, run);
        run = 1;
      }
    }
    longestStreak = Math.max(longestStreak, run);
    shortestStreak = shortestStreak === 0 ? run : Math.min(shortestStreak, run);
  }

  const today = todayKey;
  let cursor = days.has(today) ? new Date(reference) : addDays(reference, -1);
  let currentStreak = 0;
  while (days.has(localDateKey(cursor))) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  const sinceKey = localDateKey(addDays(reference, -29));
  const activeDays30 = sortedDays.filter((day) => day >= sinceKey && day <= today).length;

  return {
    totalReviews,
    reviewsToday,
    currentStreak,
    longestStreak,
    shortestStreak,
    busiestWeekday: bestKey(weekdayCounts),
    quietestWeekday: worstKey(weekdayCounts),
    busiestMonth: bestKey(monthCounts),
    peakHour: bestKey(hourCounts),
    activeDays30,
    weekdayCounts: Array.from({ length: 7 }, (_value, index) => weekdayCounts.get(index) ?? 0),
    monthCounts: Array.from({ length: 12 }, (_value, index) => monthCounts.get(index + 1) ?? 0),
    hourCounts: Array.from({ length: 24 }, (_value, index) => hourCounts.get(index) ?? 0),
  };
}

/** Etiquetas localizadas de día de la semana y hora para la UI. */
export function formatWeekday(weekday: number, language: string): string {
  const date = new Date(2024, 0, 7 + weekday, 12); // 7 ene 2024 = domingo
  return new Intl.DateTimeFormat(language, { weekday: "short" }).format(date);
}

export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}
