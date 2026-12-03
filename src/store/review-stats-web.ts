/**
 * Espejo web mínimo de `.sinnotas/progress/review-stats.txt` y
 * `.sinnotas/progress/review-ring.txt`.
 *
 * Solo se usa en la demo web (sin Tauri): guarda exactamente el mismo texto
 * plano en `localStorage`, por bóveda. No hay JSON de archivo ni una segunda
 * implementación de las reglas: parseo, merge y ámbitos son las funciones
 * puras de `src/editor/`.
 */

import {
  REVIEW_STATS_MAX_BYTES,
  filterReviewStatsScope,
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
import type { LogDeleteScope } from "./log-scope";

const STATS_STORAGE_PREFIX = "sinnotas-review-stats-v1";
const RING_STORAGE_PREFIX = "sinnotas-review-ring-v1";
/** La demo comparte ~5 MB de localStorage con el resto de la app. */
const WEB_MAX_STATS_BYTES = 4_000_000;

function normalizedVaultKey(rootPath: string | null | undefined): string {
  const value = (rootPath ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return value || "local";
}

export function webReviewStatsKey(rootPath: string | null | undefined): string {
  return `${STATS_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
}

export function webReviewRingKey(rootPath: string | null | undefined): string {
  return `${RING_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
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

function utf8Size(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return value.length * 3;
}

export function loadReviewStatsWeb(rootPath: string | null | undefined): ReviewStatsFile {
  const result = parseReviewStats(readItem(webReviewStatsKey(rootPath)));
  if (!result.ok) throw new Error(result.error.message);
  return result.stats;
}

export function saveReviewStatsWeb(
  rootPath: string | null | undefined,
  stats: ReviewStatsFile
): ReviewStatsFile {
  const current = loadReviewStatsWeb(rootPath);
  const merged = mergeReviewStats(current, stats);
  const serialized = serializeReviewStats(merged);
  if (utf8Size(serialized) > WEB_MAX_STATS_BYTES || utf8Size(serialized) > REVIEW_STATS_MAX_BYTES) {
    throw new Error("Las estadísticas de repaso superan el límite de la demo web.");
  }
  writeItem(webReviewStatsKey(rootPath), serialized);
  return merged;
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

/** Borra el ámbito pedido en ambos archivos y conserva lo que sobrevive. */
export function clearReviewScopeWeb(
  rootPath: string | null | undefined,
  scope: LogDeleteScope,
  year: number
): void {
  const stats = filterReviewStatsScope(loadReviewStatsWeb(rootPath), scope, year);
  writeItem(webReviewStatsKey(rootPath), serializeReviewStats(stats));
  const ring = filterReviewRingScope(loadReviewRingWeb(rootPath), scope, year);
  writeItem(webReviewRingKey(rootPath), serializeReviewRing(ring));
}

export function purgeReviewRingCardsWeb(
  rootPath: string | null | undefined,
  cardIds: readonly string[]
): ReviewRingFile {
  const ring = purgeReviewRingCards(loadReviewRingWeb(rootPath), cardIds);
  writeItem(webReviewRingKey(rootPath), serializeReviewRing(ring));
  return ring;
}
