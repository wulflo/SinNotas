/**
 * Adaptador tipado para los comandos Tauri que transportan datos de dominio.
 *
 * Antes cada llamada `invoke` construía sus argumentos en el sitio de uso; un
 * nombre cambiado o un argumento ausente llegaba como `undefined` al backend.
 * Aquí el contrato es explícito y las formas de datos se normalizan en un
 * único sitio.
 */
import { invoke } from "@tauri-apps/api/core";
import type {
  Backlink,
  BlockNode,
  PageData,
  PageRevision,
  RestoredSnapshot,
} from "../types";
import type { CardIdWindow, RepetitionQuery } from "../views/flashcard-index-contract";

function assertRequired(args: Record<string, unknown>, fields: readonly string[]): void {
  if (!import.meta.env.DEV) return;
  for (const field of fields) {
    if (args[field] === undefined || args[field] === null) {
      throw new Error(`invoke: falta el argumento "${field}"`);
    }
  }
}

export interface RemoteImagePayload {
  bytes: number[];
  contentType: string;
}

interface RemoteImageWire {
  bytes?: number[];
  contentType?: string;
  content_type?: string;
}

/** Descarga por Rust con la IP validada fijada (sin TOCTOU/DNS rebinding). */
export async function fetchRemoteImageCmd(source: string): Promise<RemoteImagePayload> {
  assertRequired({ source }, ["source"]);
  const wire = await invoke<RemoteImageWire>("fetch_remote_image", { source });
  return {
    bytes: wire.bytes ?? [],
    contentType: wire.contentType ?? wire.content_type ?? "",
  };
}

export interface SavePageArgs {
  filePath: string;
  blocks: BlockNode[];
  frontmatter?: string[];
}

export function savePageCmd(args: SavePageArgs): Promise<void> {
  assertRequired(args as unknown as Record<string, unknown>, ["filePath", "blocks"]);
  return invoke("save_page", {
    filePath: args.filePath,
    blocks: args.blocks,
    frontmatter: args.frontmatter ?? [],
  });
}

export function readPagesCachedCmd(paths: string[]): Promise<PageData[]> {
  assertRequired({ paths }, ["paths"]);
  return invoke<PageData[]>("read_pages_cached", { paths });
}

export function readNoteSnapshotsCmd(filePath: string): Promise<PageRevision[]> {
  assertRequired({ filePath }, ["filePath"]);
  return invoke<PageRevision[]>("read_note_snapshots", { filePath });
}

export function writePageRevisionsCmd(filePath: string, revisions: PageRevision[]): Promise<void> {
  assertRequired({ filePath, revisions }, ["filePath", "revisions"]);
  return invoke("write_page_revisions", { filePath, revisions });
}

export function deletePageCmd(filePath: string): Promise<void> {
  assertRequired({ filePath }, ["filePath"]);
  return invoke("delete_page", { filePath });
}

export function renamePageCmd(oldPath: string, newPath: string): Promise<void> {
  assertRequired({ oldPath, newPath }, ["oldPath", "newPath"]);
  return invoke("rename_page", { oldPath, newPath });
}

/** Rust serializa `Backlink` en snake_case; el resto del front usa camelCase. */
interface BacklinkWire {
  source_page?: string;
  source_path?: string;
  line_number?: number;
  snippet?: string;
  sourcePage?: string;
  sourcePath?: string;
  lineNumber?: number;
}

export interface BacklinkPage {
  items: Backlink[];
  total: number;
}

interface BacklinkPageWire {
  items?: BacklinkWire[];
  total?: number;
}

export async function findBacklinksPageCmd(
  pageTitle: string,
  offset: number,
  limit: number
): Promise<BacklinkPage> {
  assertRequired({ pageTitle, offset, limit }, ["pageTitle", "offset", "limit"]);
  const raw = await invoke<BacklinkPageWire>("find_backlinks_page", { pageTitle, offset, limit });
  return {
    items: (raw.items ?? []).map((item) => ({
      source_page: item.source_page ?? item.sourcePage ?? "",
      source_path: item.source_path ?? item.sourcePath ?? "",
      line_number: item.line_number ?? item.lineNumber ?? 0,
      snippet: item.snippet ?? "",
    })),
    total: raw.total ?? 0,
  };
}

export async function findBacklinksCmd(pageTitle: string): Promise<Backlink[]> {
  assertRequired({ pageTitle }, ["pageTitle"]);
  const raw = await invoke<BacklinkWire[]>("find_backlinks", { pageTitle });
  return raw.map((item) => ({
    source_page: item.source_page ?? item.sourcePage ?? "",
    source_path: item.source_path ?? item.sourcePath ?? "",
    line_number: item.line_number ?? item.lineNumber ?? 0,
    snippet: item.snippet ?? "",
  }));
}

export function restoreSnapshotCmd(filePath: string, snapshotId: string): Promise<RestoredSnapshot> {
  assertRequired({ filePath, snapshotId }, ["filePath", "snapshotId"]);
  return invoke<RestoredSnapshot>("restore_snapshot", { filePath, snapshotId });
}


export interface LegacyReviewPurgeResult {
  totalNotes: number;
  processedNotes: number;
  changedNotes: number;
  removedBlocks: number;
  batches: number;
  cancelled: boolean;
  deletedFiles: string[];
}

/** Purga destructiva única de `SINNOTAS-REVIEW-LOG:v1` y JSON legacy. */
export function purgeLegacyReviewLogsCmd(): Promise<LegacyReviewPurgeResult> {
  return invoke<LegacyReviewPurgeResult>("purge_legacy_review_logs", {});
}

export function readReviewStatsCmd(): Promise<string | null> {
  return invoke<string | null>("read_review_stats");
}

/** Guarda SOLO el mes indicado (presente en hora local del frontend). */
export function writeReviewStatsCmd(contents: string, year: number, month: number): Promise<string> {
  assertRequired({ contents }, ["contents"]);
  return invoke<string>("write_review_stats", { contents, year, month });
}

export function readReviewRingCmd(): Promise<string | null> {
  return invoke<string | null>("read_review_ring");
}

export function readReviewRingCacheCmd(): Promise<string | null> {
  return invoke<string | null>("read_review_ring_cache");
}

export function writeReviewRingCacheCmd(contents: string): Promise<string> {
  assertRequired({ contents }, ["contents"]);
  return invoke<string>("write_review_ring_cache", { contents });
}

export function clearReviewScopeCmd(scope: string, year: number): Promise<void> {
  return invoke("clear_review_scope", { scope, year });
}

/** Borra solo estadísticas mensuales; no toca el ring ni FSRS/Pomodoro. */
export function clearReviewStatsScopeCmd(scope: string, year: number): Promise<void> {
  return invoke("clear_review_stats_scope", { scope, year });
}

export function readFocusStatsCmd(): Promise<string | null> {
  return invoke<string | null>("read_focus_stats");
}

/** Guarda SOLO el mes indicado (presente en hora local del frontend). */
export function writeFocusStatsCmd(contents: string, year: number, month: number): Promise<string> {
  assertRequired({ contents }, ["contents"]);
  return invoke<string>("write_focus_stats", { contents, year, month });
}

export function clearFocusScopeCmd(scope: string, year: number): Promise<void> {
  return invoke("clear_focus_scope", { scope, year });
}

export function readPomodoroStateCmd(): Promise<string | null> {
  return invoke<string | null>("read_pomodoro_state");
}

export function writePomodoroStateCmd(contents: string): Promise<string> {
  assertRequired({ contents }, ["contents"]);
  return invoke<string>("write_pomodoro_state", { contents });
}

/** Limpia las rutas internas obsoletas de `.sinnotas/` y devuelve las retiradas. */
export function purgeObsoleteInternalPathsCmd(): Promise<string[]> {
  return invoke<string[]>("purge_obsolete_internal_paths");
}

/** Entrada de la papelera de notas (retención de 7 días en datos de la app). */
export interface TrashedNote {
  file: string;
  title: string;
  originalPath: string;
  deletedAtMs: number;
  size: number;
}

export function listTrashedNotesCmd(): Promise<TrashedNote[]> {
  return invoke<TrashedNote[]>("list_trashed_notes");
}

export function restoreTrashedNoteCmd(file: string): Promise<string> {
  assertRequired({ file }, ["file"]);
  return invoke<string>("restore_trashed_note", { file });
}

export function deleteTrashedNoteCmd(file: string): Promise<void> {
  assertRequired({ file }, ["file"]);
  return invoke("delete_trashed_note", { file });
}

export function purgeTrashedNotesCmd(): Promise<number> {
  return invoke<number>("purge_trashed_notes");
}

/** Archivo interno de mazos: ruta relativa validada por Rust + contenido. */
export interface FlashcardDeckFilePayload {
  path: string;
  contents: string;
}

export function readFlashcardDeckFilesCmd(): Promise<FlashcardDeckFilePayload[]> {
  return invoke<FlashcardDeckFilePayload[]>("read_flashcard_deck_files");
}

export function writeFlashcardDeckFileCmd(deckId: string, contents: string): Promise<void> {
  assertRequired({ deckId, contents }, ["deckId", "contents"]);
  return invoke("write_flashcard_deck_file", { deckId, contents });
}

/** Ventana de IDs del índice derivado (Fase 7); nunca trae tarjetas completas. */
export function queryRepetitionCardsCmd(
  query: RepetitionQuery
): Promise<CardIdWindow> {
  assertRequired({ query }, ["query"]);
  return invoke("query_repetition_cards", { query });
}

// ==================== Mantenimiento de progreso (F5) ====================

export function listProgressFilesCmd(base: "focus" | "reviews"): Promise<string[]> {
  return invoke<string[]>("list_progress_files_cmd", { base });
}

export function repairMonthlyStatsFileCmd(
  base: "focus" | "reviews",
  year: number,
  month: number,
  contents: string
): Promise<void> {
  assertRequired({ contents }, ["contents"]);
  return invoke("repair_monthly_stats_file", { base, year, month, contents });
}

// ==================== ESTRUCTURA MENSUAL (solo carga puntual) ====================

export function loadFocusStatsMonthlyCmd(year: number, month: number): Promise<string | null> {
  return invoke<string | null>("load_focus_stats_monthly", { year, month });
}

export function loadReviewStatsMonthlyCmd(year: number, month: number): Promise<string | null> {
  return invoke<string | null>("load_review_stats_monthly", { year, month });
}
