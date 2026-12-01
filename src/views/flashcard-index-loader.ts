/**
 * Carga la cola de repaso desde el índice derivado: pide solo IDs al motor
 * (Rust en Tauri, localStorage en web) y escanea únicamente las notas de esa
 * ventana. Si el índice no está listo, devuelve `false` para que el llamador
 * use `scanPages()` como fallback.
 *
 * La API de FlashcardsManager no cambia: se sigue usando `setDetectedCards()`.
 */

import type { CardIdWindow, RepetitionQuery } from "./flashcard-index-contract";
import type { Flashcard } from "../types";
import type { PageData } from "../types";
import type { FlashcardReviewOrder } from "./flashcards-manager";

const INDEX_WINDOW_LIMIT = 200;

export interface FlashcardIndexSource {
  queryFlashcardIds(
    query: RepetitionQuery,
    allowedTitles?: ReadonlySet<string>
  ): CardIdWindow | Promise<CardIdWindow>;
  getPages(): PageData[];
}

export interface CardScanner {
  scanPages(pages: PageData[]): Flashcard[];
  setDetectedCards(
    detected: Flashcard[],
    order: FlashcardReviewOrder,
    preserve?: { cardId: string; revealed: boolean }
  ): void;
}

/** `ci-<page_path>::<block_id>` → `{ pagePath, blockId }`. */
export function parseIndexedCardId(id: string): { pagePath: string; blockId: string } | null {
  if (!id.startsWith("ci-")) return null;
  const separator = id.lastIndexOf("::");
  if (separator < 3) return null;
  return {
    pagePath: id.slice(3, separator),
    blockId: id.slice(separator + 2),
  };
}

export async function loadFlashcardsFromIndex(
  source: FlashcardIndexSource,
  manager: CardScanner,
  allowedTitles: readonly string[],
  order: FlashcardReviewOrder,
  preserve?: { cardId: string; revealed: boolean }
): Promise<Flashcard[] | null> {
  const allowed = new Set(allowedTitles);
  const base: RepetitionQuery = {
    deck_id: null,
    due_before: null,
    limit: INDEX_WINDOW_LIMIT,
    offset: 0,
    order: "due",
  };

  const windows: CardIdWindow[] = [];
  const due = await source.queryFlashcardIds({ ...base, due_before: Date.now() }, allowed);
  if (due && due.ids.length > 0) windows.push(due);
  const fresh = await source.queryFlashcardIds(base, allowed);
  if (fresh && fresh.ids.length > 0) windows.push(fresh);

  const ids = [...new Set(windows.flatMap((window) => window.ids))];
  if (import.meta.env.DEV) {
    console.info("[chasqui] ventanas", {
      due: due?.ids.length ?? 0,
      nuevas: fresh?.ids.length ?? 0,
      ids: ids.length,
    });
  }
  if (ids.length === 0) return null;

  const pages = source.getPages();
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const seenBlocks = new Set<string>();
  const scannedPaths: string[] = [];
  const detected: Flashcard[] = [];
  for (const id of ids) {
    const parsed = parseIndexedCardId(id);
    if (!parsed) continue;
    const key = `${parsed.pagePath}::${parsed.blockId}`;
    if (seenBlocks.has(key)) continue;
    seenBlocks.add(key);
    const page = byPath.get(parsed.pagePath);
    if (!page) continue;
    scannedPaths.push(parsed.pagePath);
    // Un bloque puede generar varias tarjetas (un grupo de oclusión por `cId`,
    // o cloze + básica). El índice tiene una entrada por bloque, así que hay
    // que tomar TODAS las tarjetas del bloque, no solo la primera: si no, se
    // pierden las oclusiones agrupadas al cargar la cola desde el índice.
    const fromPage = manager.scanPages([page]).filter((card) => card.blockId === parsed.blockId);
    detected.push(...fromPage);
  }
  if (detected.length === 0) return null;

  if (import.meta.env.DEV) {
    console.info("[chasqui] cola desde índice", {
      notasEscaneadas: scannedPaths.length,
      tarjetas: detected.length,
    });
  }
  manager.setDetectedCards(detected, order, preserve);
  return detected;
}
