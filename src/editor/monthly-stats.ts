/**
 * F13: helpers PUROS para estadísticas mensuales en carpetas `year/month`.
 *
 * Sin `fs`, sin `require`, sin Tauri. La lectura/escritura vive en comandos
 * Rust (`load_*_stats_monthly`, `save_*_stats_monthly`, `append_*_stats_monthly`).
 * Formato interno IDÉNTICO a los archivos planos; solo cambia la ruta en disco.
 *
 * Rutas: `.sinnotas/progress/focus/<YYYY>/<MM>.txt`
 *        `.sinnotas/progress/reviews/<YYYY>/<MM>.txt`
 */

import {
  parseFocusStats,
  serializeFocusStats,
  type FocusStatsFile,
  type FocusStatsParseResult,
} from "./pomodoro-stats";
import {
  parseReviewStats,
  serializeReviewStats,
  type ReviewStatsFile,
  type ReviewStatsParseResult,
} from "./review-stats";

export const FOCUS_MONTHLY_BASE = ".sinnotas/progress/focus";
export const REVIEW_MONTHLY_BASE = ".sinnotas/progress/reviews";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** `.sinnotas/progress/focus/<YYYY>/<MM>.txt`. */
export function getFocusMonthPath(year: number, month: number): string {
  return `${FOCUS_MONTHLY_BASE}/${String(year).padStart(4, "0")}/${pad2(month)}.txt`;
}

/** `.sinnotas/progress/reviews/<YYYY>/<MM>.txt`. */
export function getReviewMonthPath(year: number, month: number): string {
  return `${REVIEW_MONTHLY_BASE}/${String(year).padStart(4, "0")}/${pad2(month)}.txt`;
}

/** Parsea un archivo mensual de focus stats (mismo formato que el plano). */
export function parseFocusMonthly(raw: string | null | undefined): FocusStatsParseResult {
  return parseFocusStats(raw);
}

/** Serializa focus stats mensuales. */
export function serializeFocusMonthly(stats: FocusStatsFile): string {
  return serializeFocusStats(stats);
}

/** Parsea un archivo mensual de review stats. */
export function parseReviewMonthly(raw: string | null | undefined): ReviewStatsParseResult {
  return parseReviewStats(raw);
}

/** Serializa review stats mensuales. */
export function serializeReviewMonthly(stats: ReviewStatsFile): string {
  return serializeReviewStats(stats);
}

/** Filtra días de un mes `YYYY-MM`. */
export function filterDaysByMonth<T extends { date: string }>(days: readonly T[], yearMonth: string): T[] {
  return days.filter((day) => day.date.startsWith(yearMonth));
}

/** `YYYY-MM` para agrupar. */
export function monthKeyOf(dateIso: string): string {
  return dateIso.slice(0, 7);
}
