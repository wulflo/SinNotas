/**
 * Mantenimiento de archivos de progreso — funciones PURAS.
 *
 * Reutiliza los mismos `parse*`/`serialize*` del formato; no sabe nada de fs,
 * Tauri ni localStorage. Detecta sintaxis rota y regenera un archivo limpio
 * conservando SOLO las líneas que el parser acepta. Aviso honesto: repara
 * sintaxis si los números sobreviven, NO recupera contadores perdidos.
 *
 * El ring de deshacer/rehacer ya no es un archivo de progreso de la bóveda:
 * vive en la caché local como JSON y una copia corrupta se ignora al leer.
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

export type ProgressFileKind = "review" | "focus";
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
  return parseFocusStats(contents).ok ? "ok" : "corrupt";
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
  return kind === "review" ? REVIEW_STATS_HEADER : FOCUS_STATS_HEADER;
}

function lineIsValid(kind: ProgressFileKind, header: string, line: string): boolean {
  const candidate = `${header}\n${line}\n`;
  if (kind === "review") {
    const result = parseReviewStats(candidate);
    return result.ok && result.stats.days.length === 1;
  }
  const result = parseFocusStats(candidate);
  return result.ok && result.stats.days.length === 1;
}

/**
 * Regenera un archivo corrupto re-serializando cabecera y líneas válidas.
 * Los totales se recalculan desde los bins.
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
  const clean = `${header}\n${valid.join("\n")}\n`;

  if (kind === "review") {
    const result = parseReviewStats(clean);
    if (!result.ok) throw new Error(result.error.message);
    return { text: serializeReviewStats(result.stats), entries: result.stats.days.length };
  }
  const result = parseFocusStats(clean);
  if (!result.ok) throw new Error(result.error.message);
  return { text: serializeFocusStats(result.stats), entries: result.stats.days.length };
}
