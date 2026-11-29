import { isTauri } from "@tauri-apps/api/core";
import {
  clearFocusLogCmd,
  clearFocusLogScopeCmd,
  readFocusLogCmd,
  readFocusLogYearCmd,
  writeFocusLogCmd,
} from "../tauri/commands";
import { entriesOutsideLogScope, type LogDeleteScope } from "./log-scope";

/** Un tramo de enfoque terminado. No guarda texto de notas. */
export interface FocusLogEvent {
  id: string;
  /** Fecha local YYYY-MM-DD del inicio del tramo. */
  date: string;
  /** ISO del inicio. */
  at: string;
  updatedAt: string;
  /** Segundos reales de enfoque de este tramo. */
  seconds: number;
}

export interface FocusLogFile {
  version: 1;
  entries: FocusLogEvent[];
}

const PROGRESS_STORAGE_KEY = "sinnotas-focus-log-v1";
const MAX_ENTRIES = 50_000;
const MAX_AGE_DAYS = 365;

function emptyFile(): FocusLogFile {
  return { version: 1, entries: [] };
}

function localDate(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(
    value.getDate()
  ).padStart(2, "0")}`;
}

function safeString(value: unknown, max = 64): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= max ? value : null;
}

function sanitizeEvent(value: unknown): FocusLogEvent | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  const id = safeString(candidate.id, 128);
  const date = safeString(candidate.date, 16);
  const at = safeString(candidate.at);
  const updatedAt = safeString(candidate.updatedAt);
  const seconds = Number(candidate.seconds);
  if (!id || !date || !at || !updatedAt
    || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || Number.isNaN(Date.parse(at))
    || Number.isNaN(Date.parse(updatedAt))
    || !Number.isFinite(seconds)
    || seconds <= 0
    || seconds > 86_400) return null;
  return { id, date, at, updatedAt, seconds: Math.floor(seconds) };
}

/** Parsea un diario de enfoque sin lanzar nunca. */
export function parseFocusLog(
  raw: string | null | undefined,
  now = Date.now(),
  maxAgeDays = MAX_AGE_DAYS
): FocusLogFile {
  if (!raw) return emptyFile();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyFile();
    const values = (parsed as { entries?: unknown }).entries;
    if (!Array.isArray(values)) return emptyFile();
    const cutoff = Number.isFinite(maxAgeDays) ? now - maxAgeDays * 86_400_000 : Number.NEGATIVE_INFINITY;
    const byId = new Map<string, FocusLogEvent>();
    for (const value of values) {
      const event = sanitizeEvent(value);
      if (!event) continue;
      const at = Date.parse(event.at);
      if (at < cutoff) continue;
      const existing = byId.get(event.id);
      if (!existing || event.updatedAt > existing.updatedAt) byId.set(event.id, event);
    }
    const entries = [...byId.values()]
      .sort((left, right) => left.at.localeCompare(right.at))
      .slice(-MAX_ENTRIES);
    return { version: 1, entries };
  } catch {
    return emptyFile();
  }
}

let file: FocusLogFile = emptyFile();
let loadPromise: Promise<void> | null = null;
let loaded = false;

export function getFocusEntries(): readonly FocusLogEvent[] {
  return file.entries;
}

/** Carga el diario desde disco (Tauri) o localStorage (demo web). */
export async function loadFocusLog(force = false): Promise<void> {
  if (loadPromise) {
    await loadPromise;
    if (!force) return;
  }
  if (loaded && !force) return;
  const task = (async () => {
    let raw: string | null = null;
    try {
      raw = isTauri() ? await readFocusLogCmd() : localStorage.getItem(PROGRESS_STORAGE_KEY);
    } catch (error) {
      console.warn("No se pudo leer el registro de enfoque:", error);
    }
    file = parseFocusLog(raw);
    loaded = true;
  })();
  loadPromise = task;
  try {
    await task;
  } finally {
    loadPromise = null;
  }
}

/** Registra un tramo de enfoque y lo persiste. */
export async function recordFocusSession(seconds: number, at = new Date()): Promise<FocusLogEvent> {
  await loadFocusLog();
  const event: FocusLogEvent = {
    id: `focus-${at.getTime()}-${Math.random().toString(36).slice(2, 10)}`,
    date: localDate(at),
    at: at.toISOString(),
    updatedAt: new Date().toISOString(),
    seconds: Math.floor(seconds),
  };
  file = parseFocusLog(JSON.stringify({ version: 1, entries: [...file.entries, event] }));
  await persist();
  return event;
}

async function persist(): Promise<void> {
  const contents = JSON.stringify(file);
  try {
    if (isTauri()) await writeFocusLogCmd(contents);
    else localStorage.setItem(PROGRESS_STORAGE_KEY, contents);
  } catch (error) {
    console.warn("No se pudo guardar el registro de enfoque:", error);
  }
}

export async function clearFocusLog(): Promise<void> {
  file = emptyFile();
  loaded = true;
  try {
    if (isTauri()) await clearFocusLogCmd();
    else localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch (error) {
    console.warn("No se pudo borrar el registro de enfoque:", error);
  }
}

/** Borra los enfocos del ámbito pedido y recarga la memoria. */
export async function clearFocusLogScope(
  scope: LogDeleteScope,
  year: number
): Promise<void> {
  if (scope === "all") {
    await clearFocusLog();
    return;
  }
  if (isTauri()) {
    await clearFocusLogScopeCmd(scope, year);
  } else {
    const entries = entriesOutsideLogScope(
      parseFocusLog(
        localStorage.getItem(PROGRESS_STORAGE_KEY),
        Date.now(),
        Number.POSITIVE_INFINITY
      ).entries,
      scope,
      year
    );
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ version: 1, entries }));
  }
  await loadFocusLog(true);
}

/** Lee solo los enfocos de un año sin tocar el diario en memoria. */
export async function readFocusYearEntries(
  year: number
): Promise<readonly FocusLogEvent[]> {
  const raw = isTauri()
    ? await readFocusLogYearCmd(year)
    : localStorage.getItem(PROGRESS_STORAGE_KEY);
  const parsed = parseFocusLog(raw, Date.now(), Number.POSITIVE_INFINITY);
  return parsed.entries.filter((entry) => entry.at.startsWith(String(year)));
}
