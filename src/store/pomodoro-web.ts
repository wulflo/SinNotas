/**
 * Espejo web mínimo de `.sinnotas/progress/focus-stats.txt` y
 * `.sinnotas/progress/pomodoro-state.txt`.
 *
 * Solo demo sin Tauri: guarda el mismo texto plano en `localStorage`, por
 * bóveda, reutilizando las funciones puras de `src/editor/`.
 */

import {
  FOCUS_STATS_MAX_BYTES,
  filterFocusStatsScope,
  mergeFocusStats,
  parseFocusStats,
  serializeFocusStats,
  type FocusStatsFile,
} from "../editor/pomodoro-stats";
import {
  mergePomodoroState,
  parsePomodoroState,
  serializePomodoroState,
  type PomodoroState,
} from "../editor/pomodoro-state";
import type { LogDeleteScope } from "./log-scope";

const FOCUS_STATS_STORAGE_PREFIX = "sinnotas-focus-stats-v1";
const POMODORO_STATE_STORAGE_PREFIX = "sinnotas-pomodoro-state-v1";
/** La demo comparte ~5 MB de localStorage con el resto de la app. */
const WEB_MAX_STATS_BYTES = 4_000_000;

function normalizedVaultKey(rootPath: string | null | undefined): string {
  const value = (rootPath ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return value || "local";
}

export function webFocusStatsKey(rootPath: string | null | undefined): string {
  return `${FOCUS_STATS_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
}

export function webPomodoroStateKey(rootPath: string | null | undefined): string {
  return `${POMODORO_STATE_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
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
        ? `No se pudieron guardar los datos de enfoque: ${error.message}`
        : "No se pudieron guardar los datos de enfoque."
    );
  }
}

function utf8Size(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return value.length * 3;
}

export function loadFocusStatsWeb(rootPath: string | null | undefined): FocusStatsFile {
  const result = parseFocusStats(readItem(webFocusStatsKey(rootPath)));
  if (!result.ok) throw new Error(result.error.message);
  return result.stats;
}

export function saveFocusStatsWeb(
  rootPath: string | null | undefined,
  stats: FocusStatsFile
): FocusStatsFile {
  const current = loadFocusStatsWeb(rootPath);
  const merged = mergeFocusStats(current, stats);
  const serialized = serializeFocusStats(merged);
  if (utf8Size(serialized) > WEB_MAX_STATS_BYTES || utf8Size(serialized) > FOCUS_STATS_MAX_BYTES) {
    throw new Error("Las estadísticas de enfoque superan el límite de la demo web.");
  }
  writeItem(webFocusStatsKey(rootPath), serialized);
  return merged;
}

export function clearFocusScopeWeb(
  rootPath: string | null | undefined,
  scope: LogDeleteScope,
  year: number
): void {
  const stats = filterFocusStatsScope(loadFocusStatsWeb(rootPath), scope, year);
  writeItem(webFocusStatsKey(rootPath), serializeFocusStats(stats));
}

export function loadPomodoroStateWeb(rootPath: string | null | undefined): PomodoroState {
  const result = parsePomodoroState(readItem(webPomodoroStateKey(rootPath)));
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
}

export function savePomodoroStateWeb(
  rootPath: string | null | undefined,
  state: PomodoroState
): PomodoroState {
  const current = loadPomodoroStateWeb(rootPath);
  const merged = mergePomodoroState(current, state);
  writeItem(webPomodoroStateKey(rootPath), serializePomodoroState(merged));
  return merged;
}

export function clearPomodoroStateWeb(rootPath: string | null | undefined): void {
  try {
    globalThis.localStorage?.removeItem(webPomodoroStateKey(rootPath));
  } catch {
    // La demo sigue funcionando en memoria aunque no pueda borrar la clave.
  }
}
