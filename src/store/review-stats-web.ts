/**
 * Espejo web de la fuente mensual de estadísticas de repaso.
 *
 * En la demo web (sin Tauri) cada mes vive en su propia clave de
 * `localStorage`, con el mismo texto que el archivo
 * `.sinnotas/progress/reviews/<YYYY>/<MM>.txt`. La lectura fusiona todos los
 * meses; la escritura sobrescribe SOLO el mes presente. El ring sigue en su
 * clave plana, separado del pasado inmutable.
 */

import {
  REVIEW_STATS_MAX_BYTES,
  mergeReviewStats,
  parseReviewStats,
  serializeReviewStats,
  type ReviewStatsFile,
} from "../editor/review-stats";
import {
  MAX_REVIEW_RING_BYTES,
  filterReviewRingScope,
  mergeReviewRing,
  parseReviewRing,
  purgeReviewRingCards,
  serializeReviewRing,
  type ReviewRingFile,
} from "../editor/review-ring";
import { filterDaysByMonth } from "../editor/monthly-stats";
import type { LogDeleteScope } from "./log-scope";

const RING_STORAGE_PREFIX = "sinnotas-review-ring-v1";
/** La demo comparte ~5 MB de localStorage con el resto de la app. */
const WEB_MAX_STATS_BYTES = 4_000_000;
const MONTHLY_STORAGE_PREFIX = "sinnotas-review-stats-monthly-v1";

function normalizedVaultKey(rootPath: string | null | undefined): string {
  const value = (rootPath ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return value || "local";
}

export function webReviewRingKey(rootPath: string | null | undefined): string {
  return `${RING_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
}

function monthlyKeyPrefix(rootPath: string | null | undefined): string {
  return `${MONTHLY_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}:`;
}

export function webReviewStatsMonthlyKey(rootPath: string | null | undefined, year: number, month: number): string {
  return `${monthlyKeyPrefix(rootPath)}${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function webReviewMonthlyKeys(rootPath: string | null | undefined): string[] {
  return monthlyKeys(rootPath);
}

function monthlyKeys(rootPath: string | null | undefined): string[] {
  const prefix = monthlyKeyPrefix(rootPath);
  const keys: string[] = [];
  try {
    for (let index = 0; index < globalThis.localStorage?.length; index += 1) {
      const key = globalThis.localStorage.key(index);
      if (key && key.startsWith(prefix) && /^\d{4}-(0[1-9]|1[0-2])$/.test(key.slice(prefix.length))) {
        keys.push(key);
      }
    }
  } catch {
    return keys;
  }
  return keys.sort();
}

function readItem(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeItem(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? `No se pudieron guardar los datos de repaso: ${error.message}`
        : "No se pudieron guardar los datos de repaso."
    );
  }
}

function removeItem(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    /* localStorage no disponible: no hay nada que borrar */
  }
}

function utf8Size(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return value.length * 3;
}

/** Fuente única web: fusiona todos los meses; nunca lee la clave plana legacy. */
export function loadReviewStatsWeb(rootPath: string | null | undefined): ReviewStatsFile {
  let merged: ReviewStatsFile = { version: 1, days: [] };
  for (const key of monthlyKeys(rootPath)) {
    const result = parseReviewStats(readItem(key));
    if (!result.ok) throw new Error(result.error.message);
    merged = mergeReviewStats(merged, result.stats);
  }
  return merged;
}

/** Sobrescribe SOLO el mes indicado; el resto de meses queda intacto. */
export function saveReviewStatsWeb(
  rootPath: string | null | undefined,
  stats: ReviewStatsFile,
  year: number,
  month: number
): ReviewStatsFile {
  const monthKey = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  const output = serializeReviewStats({
    version: 1,
    days: filterDaysByMonth(stats.days, monthKey),
  });
  if (utf8Size(output) > WEB_MAX_STATS_BYTES || utf8Size(output) > REVIEW_STATS_MAX_BYTES) {
    throw new Error("Las estadísticas de repaso superan el límite de la demo web.");
  }
  writeItem(webReviewStatsMonthlyKey(rootPath, year, month), output);
  return loadReviewStatsWeb(rootPath);
}

export function loadReviewRingWeb(rootPath: string | null | undefined): ReviewRingFile {
  const result = parseReviewRing(readItem(webReviewRingKey(rootPath)));
  if (!result.ok) throw new Error(result.error.message);
  return result.ring;
}

export function saveReviewRingWeb(
  rootPath: string | null | undefined,
  ring: ReviewRingFile
): ReviewRingFile {
  const current = loadReviewRingWeb(rootPath);
  const merged = mergeReviewRing(current, ring);
  const serialized = serializeReviewRing(merged);
  if (utf8Size(serialized) > MAX_REVIEW_RING_BYTES) {
    throw new Error("El ring de repasos supera el límite de la demo web.");
  }
  writeItem(webReviewRingKey(rootPath), serialized);
  return merged;
}

/** Elimina las claves mensuales afectadas por el ámbito, sin reescribirlas. */
function clearMonthlyScope(rootPath: string | null | undefined, scope: LogDeleteScope, year: number): void {
  const prefix = monthlyKeyPrefix(rootPath);
  for (const key of monthlyKeys(rootPath)) {
    const fileYear = Number.parseInt(key.slice(prefix.length, prefix.length + 4), 10);
    const remove =
      scope === "all" || (scope === "previous" ? fileYear < year : fileYear === year);
    if (remove) removeItem(key);
  }
}

/** Borra solo estadísticas mensuales; no toca el ring. */
export function clearReviewStatsWeb(
  rootPath: string | null | undefined,
  scope: LogDeleteScope,
  year: number
): void {
  clearMonthlyScope(rootPath, scope, year);
}

/** Borra el ámbito en stats + ring y conserva lo que sobrevive. */
export function clearReviewScopeWeb(
  rootPath: string | null | undefined,
  scope: LogDeleteScope,
  year: number
): void {
  clearMonthlyScope(rootPath, scope, year);
  const ring = filterReviewRingScope(loadReviewRingWeb(rootPath), scope, year);
  writeItem(webReviewRingKey(rootPath), serializeReviewRing(ring));
}

/** Mantenimiento: escribe EXACTAMENTE el texto ya regenerado. */
export function setReviewStatsMonthlyWeb(
  rootPath: string | null | undefined,
  year: number,
  month: number,
  text: string
): void {
  writeItem(webReviewStatsMonthlyKey(rootPath, year, month), text);
}

/** Mantenimiento: escribe EXACTAMENTE el ring ya regenerado. */
export function setReviewRingWeb(rootPath: string | null | undefined, text: string): void {
  writeItem(webReviewRingKey(rootPath), text);
}

export function purgeReviewRingCardsWeb(
  rootPath: string | null | undefined,
  cardIds: readonly string[]
): ReviewRingFile {
  const ring = purgeReviewRingCards(loadReviewRingWeb(rootPath), cardIds);
  writeItem(webReviewRingKey(rootPath), serializeReviewRing(ring));
  return ring;
}
