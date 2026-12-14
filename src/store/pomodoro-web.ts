/**
 * Espejo web de la fuente mensual de enfoque y del estado del Pomodoro.
 *
 * Cada mes vive en su propia clave de `localStorage`, con el mismo texto que
 * `.sinnotas/progress/focus/<YYYY>/<MM>.txt`. La lectura fusiona todos los
 * meses; la escritura sobrescribe SOLO el presente.
 */

import {
  FOCUS_STATS_MAX_BYTES,
  mergeFocusStats,
  parseFocusStats,
  serializeFocusStats,
  type FocusStatsFile,
} from "../editor/pomodoro-stats";
import { filterDaysByMonth } from "../editor/monthly-stats";
import {
  emptyPomodoroState,
  mergePomodoroState,
  normalizePomodoroStateForSave,
  parsePomodoroState,
  serializePomodoroState,
  type PomodoroState,
} from "../editor/pomodoro-state";
import type { LogDeleteScope } from "./log-scope";

const FOCUS_STATS_STORAGE_PREFIX = "sinnotas-focus-stats-monthly-v1";
const POMODORO_STATE_STORAGE_PREFIX = "sinnotas-pomodoro-state-v1";
/** La demo comparte ~5 MB de localStorage con el resto de la app. */
const WEB_MAX_STATS_BYTES = 4_000_000;

function normalizedVaultKey(rootPath: string | null | undefined): string {
  const value = (rootPath ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return value || "local";
}

function monthlyKeyPrefix(rootPath: string | null | undefined): string {
  return `${FOCUS_STATS_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}:`;
}

export function webFocusStatsMonthlyKey(rootPath: string | null | undefined, year: number, month: number): string {
  return `${monthlyKeyPrefix(rootPath)}${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function webFocusMonthlyKeys(rootPath: string | null | undefined): string[] {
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

/** Fuente única web: fusiona todos los meses. */
export function loadFocusStatsWeb(rootPath: string | null | undefined): FocusStatsFile {
  let merged: FocusStatsFile = { version: 1, days: [] };
  for (const key of monthlyKeys(rootPath)) {
    const result = parseFocusStats(readItem(key));
    if (!result.ok) throw new Error(result.error.message);
    merged = mergeFocusStats(merged, result.stats);
  }
  return merged;
}

/** Sobrescribe SOLO el mes indicado; el resto de meses queda intacto. */
export function saveFocusStatsWeb(
  rootPath: string | null | undefined,
  stats: FocusStatsFile,
  year: number,
  month: number
): FocusStatsFile {
  const monthKey = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  const serialized = serializeFocusStats({
    version: 1,
    days: filterDaysByMonth(stats.days, monthKey),
  });
  if (utf8Size(serialized) > WEB_MAX_STATS_BYTES || utf8Size(serialized) > FOCUS_STATS_MAX_BYTES) {
    throw new Error("Las estadísticas de enfoque superan el límite de la demo web.");
  }
  writeItem(webFocusStatsMonthlyKey(rootPath, year, month), serialized);
  return loadFocusStatsWeb(rootPath);
}

/** Mantenimiento: escribe EXACTAMENTE el texto ya regenerado. */
export function setFocusStatsMonthlyWeb(
  rootPath: string | null | undefined,
  year: number,
  month: number,
  text: string
): void {
  writeItem(webFocusStatsMonthlyKey(rootPath, year, month), text);
}

/** Elimina los meses afectados; nunca reescribe un mes pasado. */
export function clearFocusScopeWeb(
  rootPath: string | null | undefined,
  scope: LogDeleteScope,
  year: number
): void {
  const prefix = monthlyKeyPrefix(rootPath);
  for (const key of monthlyKeys(rootPath)) {
    const fileYear = Number.parseInt(key.slice(prefix.length, prefix.length + 4), 10);
    const remove = scope === "all" || (scope === "previous" ? fileYear < year : fileYear === year);
    if (remove) {
      try {
        globalThis.localStorage?.removeItem(key);
      } catch {
        /* la demo sigue funcionando aunque no pueda borrar la clave */
      }
    }
  }
}

export function loadPomodoroStateWeb(rootPath: string | null | undefined): PomodoroState {
  const raw = readItem(webPomodoroStateKey(rootPath));
  const result = parsePomodoroState(raw);
  if (result.ok) return result.state;
  // Estado corrupto o de una versión incompatible: no se bloquea el Pomodoro
  // (se conserva el texto original por si hace falta inspeccionarlo).
  console.warn("Estado del Pomodoro ilegible; se ignora:", result.error.message);
  return emptyPomodoroState();
}

export function savePomodoroStateWeb(
  rootPath: string | null | undefined,
  state: PomodoroState
): PomodoroState {
  const current = loadPomodoroStateWeb(rootPath);
  const merged = normalizePomodoroStateForSave(mergePomodoroState(current, state));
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
