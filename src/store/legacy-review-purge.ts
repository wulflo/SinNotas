/**
 * Purga destructiva única del historial viejo de repasos.
 *
 * F3/D1: no hay migración, no hay backup y no se leen eventos antiguos para
 * estadísticas. La purga elimina solo el bloque `SINNOTAS-REVIEW-LOG:v1`,
 * conservando BOM, CRLF/LF, frontmatter y texto exterior, y luego borra los
 * JSON/bin legacy de `.sinnotas/progress/`. No toca `review-stats.txt`.
 *
 * El flag local `sinnotas-legacy-review-purged-v1` se guarda por bóveda para no
 * repetir el escaneo en cada arranque. En Tauri el escaneo real vive en Rust;
 * en modo web se recorren las páginas de `sinnotas-vault-v4` y se guardan.
 */

import { isTauri } from "@tauri-apps/api/core";
import type { PageData } from "../types";
import { getAllBlocksFlat } from "../editor/tree-engine";
import { purgeLegacyReviewLogsCmd } from "../tauri/commands";

export const LEGACY_REVIEW_LOG_MARKER = "SINNOTAS-REVIEW-LOG:v1";
export const LEGACY_REVIEW_LOG_OPEN = `<!-- ${LEGACY_REVIEW_LOG_MARKER}`;
export const LEGACY_REVIEW_LOG_CLOSE = "-->";

export const LEGACY_REVIEW_PURGE_FLAG = "sinnotas-legacy-review-purged-v1";
export const LEGACY_REVIEW_PURGE_BATCH_SIZE = 40;

interface PreservedLine {
  text: string;
  eol: string;
}

function splitBom(content: string): { bom: string; body: string } {
  return content.startsWith("\uFEFF")
    ? { bom: "\uFEFF", body: content.slice(1) }
    : { bom: "", body: content };
}

function splitLinesPreservingEol(text: string): PreservedLine[] {
  const lines: PreservedLine[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\r" && text[index + 1] === "\n") {
      lines.push({ text: text.slice(start, index), eol: "\r\n" });
      index += 1;
      start = index + 1;
    } else if (text[index] === "\n") {
      lines.push({ text: text.slice(start, index), eol: "\n" });
      start = index + 1;
    }
  }
  lines.push({ text: text.slice(start), eol: "" });
  return lines;
}

function joinLines(lines: readonly PreservedLine[]): string {
  return lines.map((line) => `${line.text}${line.eol}`).join("");
}

function isMarkerLine(line: PreservedLine, marker: string): boolean {
  return line.text.trim() === marker;
}

function isBlankLine(line: PreservedLine): boolean {
  return line.text.trim().length === 0;
}

/**
 * Elimina el bloque `<!-- SINNOTAS-REVIEW-LOG:v1 ... -->` conservando todo lo
 * demás. Equivalente a `removeReviewLogBlock()` del formato viejo, sin conservar
 * el parser de eventos. Si el bloque es ambiguo, devuelve el contenido intacto.
 */
export function removeLegacyReviewLogBlock(content: string): string {
  const { bom, body } = splitBom(content);
  const lines = splitLinesPreservingEol(body);

  const openIndexes: number[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (isMarkerLine(lines[index], LEGACY_REVIEW_LOG_OPEN)) openIndexes.push(index);
  }
  if (openIndexes.length === 0) return content;
  if (openIndexes.length > 1) return content;

  const start = openIndexes[0];
  const closeIndexes: number[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    if (isMarkerLine(lines[index], LEGACY_REVIEW_LOG_CLOSE)) closeIndexes.push(index);
  }
  if (closeIndexes.length !== 1) return content;
  const end = closeIndexes[0];

  const next = [...lines.slice(0, start), ...lines.slice(end + 1)];
  // Elimina una línea en blanco adyacente como máximo, como removeReviewLogBlock.
  if (start > 0 && isBlankLine(next[start - 1])) next.splice(start - 1, 1);
  if (start < next.length && isBlankLine(next[start])) next.splice(start, 1);
  return `${bom}${joinLines(next)}`;
}

function normalizedVaultKey(rootPath: string | null | undefined): string {
  const value = (rootPath ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return value || "local";
}

export function legacyReviewPurgeFlagKey(rootPath: string | null | undefined): string {
  return `${LEGACY_REVIEW_PURGE_FLAG}:${normalizedVaultKey(rootPath)}`;
}

function readFlag(key: string): boolean {
  try {
    return globalThis.localStorage?.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    globalThis.localStorage?.setItem(key, "1");
  } catch {
    // Si no hay localStorage se reintenta; la purga es idempotente.
  }
}

export interface PurgeLegacyReviewLogsOnceOptions {
  rootPath: string | null | undefined;
  /** Páginas vivas en modo web; en Tauri Rust reescanea la bóveda. */
  pages?: readonly PageData[];
  /** Guarda una página mutada en modo web. */
  savePage?: (page: PageData) => Promise<void>;
  /** Por defecto `isTauri()`. */
  tauri?: boolean;
}

export interface PurgeLegacyReviewLogsOnceResult {
  ran: boolean;
  cancelled: boolean;
  changedNotes: number;
  removedBlocks: number;
}

/**
 * Ejecuta la purga una vez por bóveda. Si el flag ya está puesto no repetir.
 * Si la purga falla o se cancela, no marca el flag.
 */
export async function purgeLegacyReviewLogsOnce(
  options: PurgeLegacyReviewLogsOnceOptions
): Promise<PurgeLegacyReviewLogsOnceResult> {
  const key = legacyReviewPurgeFlagKey(options.rootPath);
  if (readFlag(key)) return { ran: false, cancelled: false, changedNotes: 0, removedBlocks: 0 };

  const tauri = options.tauri ?? isTauri();
  try {
    if (tauri) {
      const result = await purgeLegacyReviewLogsCmd();
      if (result.cancelled) return { ran: true, cancelled: true, changedNotes: 0, removedBlocks: 0 };
      writeFlag(key);
      return {
        ran: true,
        cancelled: false,
        changedNotes: result.changedNotes,
        removedBlocks: result.removedBlocks,
      };
    }

    const result = await purgeLegacyReviewLogsWeb(options);
    if (result.cancelled) return { ran: true, cancelled: true, changedNotes: result.changedNotes, removedBlocks: result.removedBlocks };
    writeFlag(key);
    return { ran: true, cancelled: false, changedNotes: result.changedNotes, removedBlocks: result.removedBlocks };
  } catch (error) {
    console.warn("No se pudo purgar el historial viejo de repasos:", error);
    return { ran: true, cancelled: true, changedNotes: 0, removedBlocks: 0 };
  }
}

/** Modo web: recorre páginas, quita el bloque y guarda; sin backup. */
export async function purgeLegacyReviewLogsWeb(
  options: PurgeLegacyReviewLogsOnceOptions
): Promise<{ cancelled: boolean; changedNotes: number; removedBlocks: number }> {
  const pages = options.pages ?? [];
  const savePage = options.savePage;
  let changedNotes = 0;
  let removedBlocks = 0;

  // Lotes ≤40, igual que el backend Rust.
  for (let offset = 0; offset < pages.length; offset += LEGACY_REVIEW_PURGE_BATCH_SIZE) {
    const batch = pages.slice(offset, offset + LEGACY_REVIEW_PURGE_BATCH_SIZE);
    for (const page of batch) {
      const blocks = getAllBlocksFlat(page.blocks ?? []);
      let changed = false;
      for (const block of blocks) {
        const before = block.content;
        const after = removeLegacyReviewLogBlock(before);
        if (after !== before) {
          block.content = after;
          removedBlocks += 1;
          changed = true;
        }
      }
      if (changed) {
        changedNotes += 1;
        if (savePage) await savePage(page);
      }
    }
  }

  // Sin Tauri no hay `.sinnotas/progress`; limpia claves legacy de review si existen.
  clearLegacyWebReviewKeys();

  return { cancelled: false, changedNotes, removedBlocks };
}

function clearLegacyWebReviewKeys(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key) keys.push(key);
    }
    for (const key of keys) {
      if (
        key === "sinnotas-review-progress-v1" ||
        key.startsWith("sinnotas-review-progress-v1:") ||
        key === "sinnotas-review-log-migrated-v1" ||
        key === "sinnotas-review-log-backup"
      ) {
        storage.removeItem(key);
      }
    }
  } catch {
    // La demo web no puede limpiar localStorage; la purga de páginas sigue.
  }
}
