/**
 * Mantenimiento de archivos de progreso — funciones PURAS.
 *
 * Reutiliza los mismos `parse*`/`serialize*` del formato; no sabe nada de fs,
 * Tauri ni localStorage. Detecta sintaxis rota y regenera un archivo limpio
 * conservando SOLO las líneas que el parser acepta. Aviso honesto: repara
 * sintaxis si los números sobreviven, NO recupera contadores perdidos.
 */

import {
  FOCUS_STATS_HEADER,
  parseFocusStats,
  serializeFocusStats,
} from "./pomodoro-stats";
import {
  REVIEW_STATS_HEADER,
  parseReviewStats,
  serializeReviewStats,
} from "./review-stats";
import {
  REVIEW_RING_HEADER,
  REVIEW_RING_LIMIT,
  REVIEW_RING_PATH,
  parseReviewRing,
  serializeReviewRing,
} from "./review-ring";

export { REVIEW_RING_PATH };

export type ProgressFileKind = "review" | "focus" | "ring";
export type ProgressFileStatus = "ok" | "corrupt" | "missing";

export interface ProgressFileSnapshot {
  /** Ruta relativa de la bóveda, p. ej. `.sinnotas/progress/reviews/2026/12.txt`. */
  file: string;
  kind: ProgressFileKind;
  contents: string | null;
}

export interface ProgressFileReport {
  file: string;
  kind: ProgressFileKind;
  status: ProgressFileStatus;
}

export interface ProgressRepair {
  file: string;
  kind: ProgressFileKind;
  before: string | null;
  after: string;
  entries: number;
}

/** Un archivo ausente es `missing`; uno vacío es válido y está `ok`. */
export function statusOf(kind: ProgressFileKind, contents: string | null): ProgressFileStatus {
  if (contents === null) return "missing";
  if (kind === "review") return parseReviewStats(contents).ok ? "ok" : "corrupt";
  if (kind === "focus") return parseFocusStats(contents).ok ? "ok" : "corrupt";
  return parseReviewRing(contents).ok ? "ok" : "corrupt";
}

/** Detecta corrupción de sintaxis recorriendo todos los archivos dados. */
export function detectProgressCorruption(
  files: readonly ProgressFileSnapshot[]
): ProgressFileReport[] {
  return files.map((file) => ({
    file: file.file,
    kind: file.kind,
    status: statusOf(file.kind, file.contents),
  }));
}

function headerOf(kind: ProgressFileKind): string {
  if (kind === "review") return REVIEW_STATS_HEADER;
  if (kind === "focus") return FOCUS_STATS_HEADER;
  return REVIEW_RING_HEADER;
}

function lineIsValid(kind: ProgressFileKind, header: string, line: string): boolean {
  const candidate = `${header}\n${line}\n`;
  if (kind === "review") {
    const result = parseReviewStats(candidate);
    return result.ok && result.stats.days.length === 1;
  }
  if (kind === "focus") {
    const result = parseFocusStats(candidate);
    return result.ok && result.stats.days.length === 1;
  }
  const result = parseReviewRing(candidate);
  return result.ok && result.ring.events.length === 1;
}

/**
 * Regenera un archivo corrupto re-serializando cabecera y líneas válidas.
 * Los totales se recalculan desde los bins y el ring se recorta a 10 eventos.
 */
export function repairProgressFile(
  kind: ProgressFileKind,
  contents: string
): { text: string; entries: number } {
  const header = headerOf(kind);
  const lines = contents
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line !== header);
  const valid = lines.filter((line) => lineIsValid(kind, header, line));
  // El ring se recorta a 10 antes de parsear: el parser rechaza más eventos.
  const kept = kind === "ring" ? valid.slice(-REVIEW_RING_LIMIT) : valid;
  const clean = `${header}\n${kept.join("\n")}\n`;

  if (kind === "review") {
    const result = parseReviewStats(clean);
    if (!result.ok) throw new Error(result.error.message);
    return { text: serializeReviewStats(result.stats), entries: result.stats.days.length };
  }
  if (kind === "focus") {
    const result = parseFocusStats(clean);
    if (!result.ok) throw new Error(result.error.message);
    return { text: serializeFocusStats(result.stats), entries: result.stats.days.length };
  }
  const result = parseReviewRing(clean);
  if (!result.ok) throw new Error(result.error.message);
  return { text: serializeReviewRing(result.ring), entries: result.ring.events.length };
}
