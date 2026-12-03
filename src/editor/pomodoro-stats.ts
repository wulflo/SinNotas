/**
 * Estadísticas anónimas de enfoque — `.sinnotas/progress/focus-stats.txt`.
 *
 * Una línea por fecha y dispositivo: segundos de enfoque, sesiones completadas
 * y 24 bins horarios. Sin identidad de tarjeta ni de nota. Sustituye a los
 * shards JSON `.sinnotas/progress/focus/YYYY-MM.json`.
 */

export const FOCUS_STATS_VERSION = 1;
export const FOCUS_STATS_PATH = ".sinnotas/progress/focus-stats.txt";
export const FOCUS_STATS_HEADER = `SINNOTAS-FOCUS-STATS:v${FOCUS_STATS_VERSION}`;
export const FOCUS_STATS_MAX_BYTES = 5 * 1024 * 1024;
export const FOCUS_STATS_MAX_LINES = 50_000;
export const FOCUS_STATS_HOURS = 24;

export interface FocusStatsDay {
  /** Fecha local `YYYY-MM-DD`. */
  date: string;
  /** Identificador opaco de instalación (`dev-*`). */
  deviceId: string;
  /** Suma de los 24 bins; se recalcula al serializar. */
  focusSeconds: number;
  completedSessions: number;
  /** Exactamente 24 bins; el índice es la hora local. */
  hours: number[];
}

export interface FocusStatsFile {
  version: 1;
  days: FocusStatsDay[];
}

export interface FocusStatsIncrement {
  date: string;
  deviceId: string;
  /** Hora local 0–23. */
  hour: number;
  seconds: number;
  /** Incrementa el contador de sesiones completadas. */
  completedSession?: boolean;
}

export type FocusStatsErrorCode =
  | "too-large"
  | "too-many-lines"
  | "bad-header"
  | "unsupported-version"
  | "invalid-line";

export interface FocusStatsParseError {
  code: FocusStatsErrorCode;
  message: string;
  line?: number;
}

export type FocusStatsParseResult =
  | { ok: true; stats: FocusStatsFile }
  | { ok: false; error: FocusStatsParseError };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEVICE_PATTERN = /^[^\s|]{1,128}$/;

function emptyStats(): FocusStatsFile {
  return { version: 1, days: [] };
}

function utf8Size(value: string): number {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value).length;
  return value.length * 3;
}

function emptyHours(): number[] {
  return Array.from({ length: FOCUS_STATS_HOURS }, () => 0);
}

function cloneDay(day: FocusStatsDay): FocusStatsDay {
  return {
    date: day.date,
    deviceId: day.deviceId,
    focusSeconds: day.focusSeconds,
    completedSessions: day.completedSessions,
    hours: [...day.hours],
  };
}

function recomputeTotals(day: FocusStatsDay): void {
  day.focusSeconds = day.hours.reduce((total, seconds) => total + seconds, 0);
}

function sortDays(days: FocusStatsDay[]): FocusStatsDay[] {
  return days.sort(
    (left, right) =>
      left.date.localeCompare(right.date) || left.deviceId.localeCompare(right.deviceId)
  );
}

function parseCount(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function parseDay(line: string): FocusStatsDay | undefined {
  const parts = line.split("|");
  if (parts.length !== 5) return undefined;
  const [date, deviceId, secondsRaw, sessionsRaw, binsRaw] = parts;
  if (!DATE_PATTERN.test(date) || !DEVICE_PATTERN.test(deviceId)) return undefined;
  const focusSeconds = parseCount(secondsRaw);
  const completedSessions = parseCount(sessionsRaw);
  if (focusSeconds === undefined || completedSessions === undefined) return undefined;

  const binParts = binsRaw.split(",");
  if (binParts.length !== FOCUS_STATS_HOURS) return undefined;
  const hours: number[] = [];
  for (let index = 0; index < binParts.length; index += 1) {
    const fields = binParts[index].split("/");
    if (fields.length !== 2) return undefined;
    const hour = parseCount(fields[0]);
    const seconds = parseCount(fields[1]);
    if (hour !== index || seconds === undefined) return undefined;
    hours.push(seconds);
  }

  const day: FocusStatsDay = { date, deviceId, focusSeconds, completedSessions, hours };
  if (hours.reduce((total, seconds) => total + seconds, 0) !== focusSeconds) return undefined;
  return day;
}

/** Parsea sin lanzar; un archivo corrupto no se debe reescribir. */
export function parseFocusStats(raw: string | null | undefined): FocusStatsParseResult {
  if (!raw || raw.trim().length === 0) return { ok: true, stats: emptyStats() };
  if (utf8Size(raw) > FOCUS_STATS_MAX_BYTES) {
    return {
      ok: false,
      error: { code: "too-large", message: "El archivo de enfoque supera 5 MB." },
    };
  }
  const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines.length > FOCUS_STATS_MAX_LINES + 1) {
    return {
      ok: false,
      error: { code: "too-many-lines", message: "El archivo de enfoque supera 50.000 líneas." },
    };
  }
  const header = (lines.shift() ?? "").trim();
  if (header !== FOCUS_STATS_HEADER) {
    if (header.startsWith("SINNOTAS-FOCUS-STATS:v")) {
      return {
        ok: false,
        error: { code: "unsupported-version", message: `Versión no soportada: ${header}` },
      };
    }
    return {
      ok: false,
      error: { code: "bad-header", message: "Falta la cabecera SINNOTAS-FOCUS-STATS:v1." },
    };
  }

  const days: FocusStatsDay[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    const day = parseDay(line);
    if (!day) {
      return {
        ok: false,
        error: {
          code: "invalid-line",
          message: `Línea de enfoque inválida: ${line.slice(0, 120)}`,
          line: index + 2,
        },
      };
    }
    days.push(day);
  }
  return { ok: true, stats: { version: 1, days: sortDays(days) } };
}

/** Serializa con `focusSeconds` derivado de los bins. */
export function serializeFocusStats(stats: FocusStatsFile): string {
  const days = sortDays(stats.days.map(cloneDay));
  for (const day of days) recomputeTotals(day);
  const lines = days.map((day) => {
    const bins = day.hours.map((seconds, index) => `${index}/${seconds}`).join(",");
    return `${day.date}|${day.deviceId}|${day.focusSeconds}|${day.completedSessions}|${bins}`;
  });
  const output = `${FOCUS_STATS_HEADER}\n${lines.length > 0 ? `${lines.join("\n")}\n` : ""}`;
  if (utf8Size(output) > FOCUS_STATS_MAX_BYTES) {
    throw new RangeError("Las estadísticas de enfoque superan 5 MB.");
  }
  return output;
}

/** Merge por máximo por dispositivo/fecha/hora; idempotente. */
export function mergeFocusStats(...files: readonly FocusStatsFile[]): FocusStatsFile {
  const byKey = new Map<string, FocusStatsDay>();
  for (const file of files) {
    for (const day of file.days) {
      const key = `${day.date}|${day.deviceId}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, cloneDay(day));
        continue;
      }
      for (let hour = 0; hour < FOCUS_STATS_HOURS; hour += 1) {
        existing.hours[hour] = Math.max(existing.hours[hour], day.hours[hour]);
      }
      existing.completedSessions = Math.max(existing.completedSessions, day.completedSessions);
      recomputeTotals(existing);
    }
  }
  return { version: 1, days: sortDays([...byKey.values()]) };
}

/** Suma segundos a una hora y, opcionalmente, una sesión completada. */
export function incrementFocusStats(
  stats: FocusStatsFile,
  increment: FocusStatsIncrement
): FocusStatsFile {
  if (!DATE_PATTERN.test(increment.date)) throw new RangeError("Fecha de enfoque inválida.");
  if (!DEVICE_PATTERN.test(increment.deviceId)) throw new RangeError("Dispositivo inválido.");
  if (!Number.isInteger(increment.hour) || increment.hour < 0 || increment.hour >= FOCUS_STATS_HOURS) {
    throw new RangeError("Hora de enfoque inválida.");
  }
  if (!Number.isFinite(increment.seconds) || increment.seconds < 0) {
    throw new RangeError("Segundos de enfoque inválidos.");
  }
  const next: FocusStatsFile = { version: 1, days: stats.days.map(cloneDay) };
  let day = next.days.find(
    (candidate) =>
      candidate.date === increment.date && candidate.deviceId === increment.deviceId
  );
  if (!day) {
    day = {
      date: increment.date,
      deviceId: increment.deviceId,
      focusSeconds: 0,
      completedSessions: 0,
      hours: emptyHours(),
    };
    next.days.push(day);
  }
  day.hours[increment.hour] += Math.floor(increment.seconds);
  if (increment.completedSession) day.completedSessions += 1;
  recomputeTotals(day);
  next.days = sortDays(next.days);
  return next;
}

/** Devuelve los días que SOBREVIVEN al borrado por ámbito. */
export function filterFocusStatsScope(
  stats: FocusStatsFile,
  scope: "all" | "previous" | "current",
  year: number
): FocusStatsFile {
  if (scope === "all") return emptyStats();
  const prefix = `${year}-`;
  return {
    version: 1,
    days: stats.days
      .filter((day) =>
        scope === "previous" ? day.date >= prefix : !day.date.startsWith(prefix)
      )
      .map(cloneDay),
  };
}
