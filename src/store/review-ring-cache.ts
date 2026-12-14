/**
 * Caché local del ring de deshacer/rehacer.
 *
 * El ring es historial del dispositivo, no un dato de la bóveda: en Tauri vive
 * en el directorio de datos de la app (`read_review_ring_cache` /
 * `write_review_ring_cache`) y en web/Mobile web en `localStorage` con la clave
 * v2. El texto `R3` de `.sinnotas/progress/review-ring.txt` solo se lee una vez
 * para migrar el historial antiguo; nunca se sobrescribe.
 */

import { isTauri } from "@tauri-apps/api/core";
import {
  emptyReviewRing,
  parseReviewRing,
  parseReviewRingJson,
  serializeReviewRingJson,
  type ReviewRingFile,
} from "../editor/review-ring";
import {
  readReviewRingCacheCmd,
  readReviewRingCmd,
  writeReviewRingCacheCmd,
} from "../tauri/commands";
import { webReviewRingKey } from "./review-stats-web";

const RING_CACHE_STORAGE_PREFIX = "sinnotas-review-ring-v2";

function normalizedVaultKey(rootPath: string | null | undefined): string {
  const value = (rootPath ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return value || "local";
}

export function webReviewRingCacheKey(rootPath: string | null | undefined): string {
  return `${RING_CACHE_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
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
        ? `No se pudo guardar el historial de repasos: ${error.message}`
        : "No se pudo guardar el historial de repasos."
    );
  }
}

async function readCacheRaw(rootPath: string | null | undefined): Promise<string | null> {
  return isTauri()
    ? readReviewRingCacheCmd()
    : readItem(webReviewRingCacheKey(rootPath));
}

async function writeCacheRaw(
  rootPath: string | null | undefined,
  contents: string
): Promise<void> {
  if (isTauri()) {
    await writeReviewRingCacheCmd(contents);
    return;
  }
  writeItem(webReviewRingCacheKey(rootPath), contents);
}

/** Lee el ring local; un contenido corrupto se ignora sin bloquear el repaso. */
export async function loadReviewRingCache(
  rootPath: string | null | undefined
): Promise<ReviewRingFile> {
  let raw: string | null = null;
  try {
    raw = await readCacheRaw(rootPath);
  } catch (error) {
    console.warn("No se pudo leer el ring de repasos:", error);
  }
  const parsed = parseReviewRingJson(raw);
  if (parsed.ok) return parsed.ring;
  console.warn("Ring de repasos ilegible; se ignora:", parsed.error.message);
  return emptyReviewRing();
}

/** Guarda el ring JSON v2 y devuelve la copia normalizada. */
export async function saveReviewRingCache(
  rootPath: string | null | undefined,
  ring: ReviewRingFile
): Promise<ReviewRingFile> {
  const serialized = serializeReviewRingJson(ring);
  const parsed = parseReviewRingJson(serialized);
  if (!parsed.ok) throw new Error(parsed.error.message);
  await writeCacheRaw(rootPath, serialized);
  return parsed.ring;
}

/**
 * Importa una sola vez el ring antiguo de la bóveda si la caché aún no existe.
 * Si la caché existe (aunque esté vacía) no se toca: evita resucitar historial
 * ya borrado. Un ring legacy corrupto se ignora con aviso.
 */
export async function migrateLegacyReviewRing(
  rootPath: string | null | undefined
): Promise<boolean> {
  let cacheRaw: string | null = null;
  try {
    cacheRaw = await readCacheRaw(rootPath);
  } catch {
    cacheRaw = null;
  }
  if (cacheRaw !== null) return false;

  let legacyRaw: string | null = null;
  try {
    legacyRaw = isTauri()
      ? await readReviewRingCmd()
      : readItem(webReviewRingKey(rootPath));
  } catch (error) {
    console.warn("No se pudo leer el ring antiguo:", error);
    return false;
  }
  if (!legacyRaw || !legacyRaw.trim()) return false;

  const legacy = parseReviewRing(legacyRaw);
  if (!legacy.ok) {
    console.warn("El ring antiguo no se pudo migrar:", legacy.error.message);
    return false;
  }
  if (legacy.ring.events.length === 0) return false;

  await writeCacheRaw(rootPath, serializeReviewRingJson(legacy.ring));
  return true;
}
