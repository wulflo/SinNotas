import type { ReviewProgressEvent } from "../store/review-progress";
import type { ReviewStatsDay } from "../editor/review-stats";

export interface ReviewHeatmapDay {
  date: string | null;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

/** Un mes de la cinta anual: una fila con un cuadrito por día del mes. */
export interface ReviewHeatmapMonth {
  /** `YYYY-MM`, estable para claves y tests. */
  key: string;
  label: string;
  days: ReviewHeatmapDay[];
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function parseLocalDate(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return dateKey(date) === value ? date : null;
}

function levelFor(count: number): ReviewHeatmapDay["level"] {
  if (count === 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Conteos netos por fecha derivados de las stats anónimas. No expande un
 * evento por repaso: suma `applied − undone` por hora y dispositivo.
 */
export function reviewHeatmapCountsFromStats(
  counters: readonly ReviewStatsDay[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const counter of counters) {
    let net = 0;
    for (const hour of counter.hours) net += Math.max(0, hour.applied - hour.undone);
    if (net <= 0) continue;
    counts.set(counter.date, (counts.get(counter.date) ?? 0) + net);
  }
  return counts;
}

function buildReviewHeatmapYearFromCounts(
  counts: ReadonlyMap<string, number>,
  requestedStart: string,
  requestedEnd: string
): ReviewHeatmapMonth[] {
  const end = parseLocalDate(requestedEnd);
  if (!end) return [];
  const requested = parseLocalDate(requestedStart) ?? end;
  const earliest = addDays(end, -364);
  const start = requested < earliest ? earliest : requested > end ? end : requested;
  const startKey = dateKey(start);
  const endKey = dateKey(end);

  const months: ReviewHeatmapMonth[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1, 12);
  while (cursor <= end) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days: ReviewHeatmapDay[] = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day, 12);
      const key = dateKey(date);
      if (key < startKey || key > endKey) {
        days.push({ date: null, count: 0, level: 0 });
        continue;
      }
      const count = counts.get(key) || 0;
      days.push({ date: key, count, level: levelFor(count) });
    }
    months.push({
      key: `${year}-${String(month + 1).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat(undefined, { month: "short" }).format(cursor),
      days,
    });
    cursor.setMonth(month + 1);
  }
  return months;
}

/**
 * Cinta anual a partir de eventos (`date`/`state`). Se conserva para tests y
 * compatibilidad; las superficies nuevas usan `buildReviewHeatmapYearFromStats`.
 */
export function buildReviewHeatmapYear(
  entries: readonly Pick<ReviewProgressEvent, "date" | "state">[],
  requestedStart: string,
  requestedEnd: string
): ReviewHeatmapMonth[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.state !== "applied") continue;
    counts.set(entry.date, (counts.get(entry.date) ?? 0) + 1);
  }
  return buildReviewHeatmapYearFromCounts(counts, requestedStart, requestedEnd);
}

/**
 * F7.2: entradas de heatmap a partir de stats anónimas. No expande eventos ni
 * lee el ring.
 */
export function reviewHeatmapEntriesFromStats(
  counters: readonly ReviewStatsDay[]
): ReviewHeatmapDay[] {
  return [...reviewHeatmapCountsFromStats(counters).entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, count]) => ({ date, count, level: levelFor(count) }));
}

/** Cinta anual a partir de los contadores anónimos; no toca el ring. */
export function buildReviewHeatmapYearFromStats(
  counters: readonly ReviewStatsDay[],
  requestedStart: string,
  requestedEnd: string
): ReviewHeatmapMonth[] {
  return buildReviewHeatmapYearFromCounts(
    reviewHeatmapCountsFromStats(counters),
    requestedStart,
    requestedEnd
  );
}

/** Nudo de un quipu: una semana, teñido según los días que se estudió. */
export interface HeatmapQuipuKnot {
  x: number;
  y: number;
  weekStart: string;
  daysStudied: number;
  /** 0–1: proporción de días de la semana con repasos. */
  intensity: number;
}

export interface HeatmapQuipuThread {
  x: number;
  knots: HeatmapQuipuKnot[];
}

export interface HeatmapQuipuKnotSize {
  width: number;
  height: number;
  radius: number;
}

export interface HeatmapQuipuResult {
  threads: HeatmapQuipuThread[];
  knotSize: HeatmapQuipuKnotSize;
}

const QUIPU_THREAD_START_X = 20;
const QUIPU_STEP_X = 20;
const QUIPU_KNOT_START_Y = 34;
const QUIPU_KNOT_END_Y = 158;
const QUIPU_KNOT_WIDTH = 15;
const QUIPU_KNOT_HEIGHT = 9.6;
const QUIPU_KNOT_RADIUS = 2;

function mondayKey(date: Date): string {
  const offset = (date.getDay() + 6) % 7;
  return dateKey(addDays(date, -offset));
}

/**
 * Quipu colgante: cordel horizontal arriba y doce hilos verticales (uno por
 * mes) cayendo hacia abajo, con un nudo por semana. Todos los nudos son
 * opacos; su color vira al acento según los días estudiados esa semana.
 */
export function buildReviewHeatmapQuipu(
  months: readonly ReviewHeatmapMonth[],
  entries: readonly Pick<ReviewProgressEvent, "date" | "state">[]
): HeatmapQuipuResult {
  const studied = new Set<string>();
  for (const entry of entries) {
    if (entry.state === "applied") studied.add(entry.date);
  }
  return buildQuipuFromStudiedDays(months, studied);
}

/** Quipu a partir de la cinta ya construida: un día cuenta si su neto > 0. */
export function buildReviewHeatmapQuipuFromMonths(
  months: readonly ReviewHeatmapMonth[]
): HeatmapQuipuResult {
  const studied = new Set<string>();
  for (const month of months) {
    for (const day of month.days) {
      if (day.date && day.count > 0) studied.add(day.date);
    }
  }
  return buildQuipuFromStudiedDays(months, studied);
}

function buildQuipuFromStudiedDays(
  months: readonly ReviewHeatmapMonth[],
  studied: ReadonlySet<string>
): HeatmapQuipuResult {
  const threads: HeatmapQuipuThread[] = months.map((month, monthIndex) => {
    const weeks = new Map<string, number>();
    for (const day of month.days) {
      if (!day.date) continue;
      const parsed = parseLocalDate(day.date);
      if (!parsed) continue;
      const key = mondayKey(parsed);
      weeks.set(key, (weeks.get(key) || 0) + (studied.has(day.date) ? 1 : 0));
    }

    const ordered = [...weeks.entries()];
    const step = ordered.length > 1
      ? (QUIPU_KNOT_END_Y - QUIPU_KNOT_START_Y) / (ordered.length - 1)
      : 0;
    const x = QUIPU_THREAD_START_X + monthIndex * QUIPU_STEP_X;
    return {
      x: Number(x.toFixed(2)),
      knots: ordered.map(([weekStart, daysStudied], index) => ({
        x: Number(x.toFixed(2)),
        y: Number((QUIPU_KNOT_START_Y + index * step).toFixed(2)),
        weekStart,
        daysStudied,
        intensity: Math.min(1, daysStudied / 7),
      })),
    };
  });

  return {
    threads,
    knotSize: {
      width: QUIPU_KNOT_WIDTH,
      height: QUIPU_KNOT_HEIGHT,
      radius: QUIPU_KNOT_RADIUS,
    },
  };
}

export function defaultHeatmapStart(endDate: string, days = 90): string {
  const end = parseLocalDate(endDate);
  return end ? dateKey(addDays(end, -(Math.max(1, Math.min(365, days)) - 1))) : endDate;
}
