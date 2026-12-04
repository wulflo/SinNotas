/**
 * Estadísticas anónimas de repaso — `.sinnotas/progress/review-stats.txt`.
 *
 * Una línea por fecha y dispositivo con 24 bins horarios. No contiene
 * `cardId`, `pageId`, rutas ni texto: solo números. `applied` y `undone` son
 * contadores PN (nunca decrecen); el neto se calcula por hora.
 */

export const REVIEW_STATS_VERSION = 1;
export const REVIEW_STATS_PATH = ".sinnotas/progress/review-stats.txt";
export const REVIEW_STATS_HEADER = `SINNOTAS-REVIEW-STATS:v${REVIEW_STATS_VERSION}`;
export const REVIEW_STATS_MAX_BYTES = 5 * 1024 * 1024;
export const REVIEW_STATS_MAX_LINES = 50_000;
export const REVIEW_STATS_HOURS = 24;

export interface ReviewStatsHour {
  applied: number;
  undone: number;
}

export interface ReviewStatsDay {
  /** Fecha local `YYYY-MM-DD`. */
  date: string;
  /** Identificador opaco de instalación (`dev-*`). */
  deviceId: string;
  applied: number;
  undone: number;
  /** Exactamente 24 bins; el índice es la hora local. */
  hours: ReviewStatsHour[];
}

export interface ReviewStatsFile {
  version: 1;
  days: ReviewStatsDay[];
}

export interface ReviewStatsIncrement {
  date: string;
  deviceId: string;
  /** Hora local 0–23. */
  hour: number;
  kind: "applied" | "undone";
}

export type ReviewStatsErrorCode =
  | "too-large"
  | "too-many-lines"
  | "bad-header"
  | "unsupported-version"
  | "invalid-line";

export interface ReviewStatsParseError {
  code: ReviewStatsErrorCode;
  message: string;
  /** Línea 1-based dentro del archivo, si aplica. */
  line?: number;
}

export type ReviewStatsParseResult =
  | { ok: true; stats: ReviewStatsFile }
  | { ok: false; error: ReviewStatsParseError };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEVICE_PATTERN = /^[^\s|]{1,128}$/;

function emptyStats(): ReviewStatsFile {
  return { version: 1, days: [] };
}

function utf8Size(value: string): number {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value).length;
  return value.length * 3;
}

function emptyHours(): ReviewStatsHour[] {
  return Array.from({ length: REVIEW_STATS_HOURS }, () => ({ applied: 0, undone: 0 }));
}

function cloneDay(day: ReviewStatsDay): ReviewStatsDay {
  return {
    date: day.date,
    deviceId: day.deviceId,
    applied: day.applied,
    undone: day.undone,
    hours: day.hours.map((hour) => ({ applied: hour.applied, undone: hour.undone })),
  };
}

function recomputeTotals(day: ReviewStatsDay): void {
  day.applied = day.hours.reduce((total, hour) => total + hour.applied, 0);
  day.undone = day.hours.reduce((total, hour) => total + hour.undone, 0);
}

function sortDays(days: ReviewStatsDay[]): ReviewStatsDay[] {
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

function parseDay(line: string): ReviewStatsDay | undefined {
  const parts = line.split("|");
  if (parts.length !== 5) return undefined;
  const [date, deviceId, appliedRaw, undoneRaw, binsRaw] = parts;
  if (!DATE_PATTERN.test(date) || !DEVICE_PATTERN.test(deviceId)) return undefined;
  const applied = parseCount(appliedRaw);
  const undone = parseCount(undoneRaw);
  if (applied === undefined || undone === undefined) return undefined;

  const binParts = binsRaw.split(",");
  if (binParts.length !== REVIEW_STATS_HOURS) return undefined;
  const hours: ReviewStatsHour[] = [];
  for (let index = 0; index < binParts.length; index += 1) {
    const fields = binParts[index].split("/");
    if (fields.length !== 3) return undefined;
    const hour = parseCount(fields[0]);
    const hourApplied = parseCount(fields[1]);
    const hourUndone = parseCount(fields[2]);
    if (hour !== index || hourApplied === undefined || hourUndone === undefined) return undefined;
    hours.push({ applied: hourApplied, undone: hourUndone });
  }

  const day: ReviewStatsDay = { date, deviceId, applied, undone, hours };
  const sumApplied = hours.reduce((total, hour) => total + hour.applied, 0);
  const sumUndone = hours.reduce((total, hour) => total + hour.undone, 0);
  // Los totales se guardan para lectura rápida; si no cuadran, el archivo está
  // corrupto y no se debe reescribir.
  if (sumApplied !== applied || sumUndone !== undone) return undefined;
  return day;
}

/** Parsea sin lanzar. Un archivo corrupto devuelve error y no se normaliza. */
export function parseReviewStats(raw: string | null | undefined): ReviewStatsParseResult {
  if (!raw || raw.trim().length === 0) return { ok: true, stats: emptyStats() };
  if (utf8Size(raw) > REVIEW_STATS_MAX_BYTES) {
    return {
      ok: false,
      error: { code: "too-large", message: "El archivo de estadísticas supera 5 MB." },
    };
  }
  const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines.length > REVIEW_STATS_MAX_LINES + 1) {
    return {
      ok: false,
      error: { code: "too-many-lines", message: "El archivo de estadísticas supera 50.000 líneas." },
    };
  }
  const header = (lines.shift() ?? "").trim();
  if (header !== REVIEW_STATS_HEADER) {
    if (header.startsWith("SINNOTAS-REVIEW-STATS:v")) {
      return {
        ok: false,
        error: { code: "unsupported-version", message: `Versión no soportada: ${header}` },
      };
    }
    return {
      ok: false,
      error: { code: "bad-header", message: "Falta la cabecera SINNOTAS-REVIEW-STATS:v1." },
    };
  }

  const days: ReviewStatsDay[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    const day = parseDay(line);
    if (!day) {
      return {
        ok: false,
        error: {
          code: "invalid-line",
          message: `Línea de estadísticas inválida: ${line.slice(0, 120)}`,
          line: index + 2,
        },
      };
    }
    days.push(day);
  }
  return { ok: true, stats: { version: 1, days: sortDays(days) } };
}

/** Serializa con totales derivados de los bins. */
export function serializeReviewStats(stats: ReviewStatsFile): string {
  const days = sortDays(stats.days.map(cloneDay));
  for (const day of days) recomputeTotals(day);
  const lines = days.map((day) => {
    const bins = day.hours
      .map((hour, index) => `${index}/${hour.applied}/${hour.undone}`)
      .join(",");
    return `${day.date}|${day.deviceId}|${day.applied}|${day.undone}|${bins}`;
  });
  const output = `${REVIEW_STATS_HEADER}\n${lines.length > 0 ? `${lines.join("\n")}\n` : ""}`;
  if (utf8Size(output) > REVIEW_STATS_MAX_BYTES) {
    throw new RangeError("Las estadísticas de repaso superan 5 MB.");
  }
  return output;
}

/**
 * Merge multi-dispositivo: máximo por dispositivo/fecha/hora. Nunca suma dos
 * copias del mismo contador, así sincronizar dos veces es idempotente.
 */
export function mergeReviewStats(...files: readonly ReviewStatsFile[]): ReviewStatsFile {
  const byKey = new Map<string, ReviewStatsDay>();
  for (const file of files) {
    for (const day of file.days) {
      const key = `${day.date}|${day.deviceId}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, cloneDay(day));
        continue;
      }
      for (let hour = 0; hour < REVIEW_STATS_HOURS; hour += 1) {
        existing.hours[hour] = {
          applied: Math.max(existing.hours[hour].applied, day.hours[hour].applied),
          undone: Math.max(existing.hours[hour].undone, day.hours[hour].undone),
        };
      }
      recomputeTotals(existing);
    }
  }
  return { version: 1, days: sortDays([...byKey.values()]) };
}

/** Añade un repaso aplicado o deshecho a la hora indicada. */
export function incrementReviewStats(
  stats: ReviewStatsFile,
  increment: ReviewStatsIncrement
): ReviewStatsFile {
  if (!DATE_PATTERN.test(increment.date)) throw new RangeError("Fecha de repaso inválida.");
  if (!DEVICE_PATTERN.test(increment.deviceId)) throw new RangeError("Dispositivo inválido.");
  if (!Number.isInteger(increment.hour) || increment.hour < 0 || increment.hour >= REVIEW_STATS_HOURS) {
    throw new RangeError("Hora de repaso inválida.");
  }
  const next: ReviewStatsFile = { version: 1, days: stats.days.map(cloneDay) };
  let day = next.days.find(
    (candidate) =>
      candidate.date === increment.date && candidate.deviceId === increment.deviceId
  );
  if (!day) {
    day = {
      date: increment.date,
      deviceId: increment.deviceId,
      applied: 0,
      undone: 0,
      hours: emptyHours(),
    };
    next.days.push(day);
  }
  const bin = day.hours[increment.hour];
  if (increment.kind === "applied") bin.applied += 1;
  else bin.undone += 1;
  recomputeTotals(day);
  next.days = sortDays(next.days);
  return next;
}

/**
 * Neto real de repasos con `undone-target=a`: el `undone` se contabiliza en el
 * mes actual aunque su `applied` original viva en un mes pasado inmutable, así
 * que la compensación es global y no puede hacerse bin a bin.
 */
export function netReviewStats(stats: ReviewStatsFile): number {
  let applied = 0;
  let undone = 0;
  for (const day of stats.days) {
    applied += day.applied;
    undone += day.undone;
  }
  return Math.max(0, applied - undone);
}

/**
 * Devuelve los días que SOBREVIVEN a un borrado por ámbito. Igual que
 * `entriesOutsideLogScope`: `previous` borra años anteriores, `current` borra
 * solo el año indicado y `all` no deja nada.
 */
export function filterReviewStatsScope(
  stats: ReviewStatsFile,
  scope: "all" | "previous" | "current",
  year: number
): ReviewStatsFile {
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
