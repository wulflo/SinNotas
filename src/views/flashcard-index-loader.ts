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
  preserve?: { cardId: string; revealed: boolean },
  /** Si cambia sesión/sync, no aplicar `setDetectedCards` obsoleto. */
  shouldApply: () => boolean = () => true
): Promise<Flashcard[] | null> {
  const allowed = new Set(allowedTitles);
  const base: RepetitionQuery = {
    deck_id: null,
    due_before: null,
    limit: INDEX_WINDOW_LIMIT,
    offset: 0,
    order: "due",
  };

  // `order: "due"` ya coloca todas las vencidas antes de las futuras, así
  // que una segunda consulta con `due_before` solo repetiría esos IDs.
  const window = await source.queryFlashcardIds(base, allowed);
  const ids = [...new Set(window.ids)];
  if (import.meta.env.DEV) {
    console.info("[chasqui] ventana", { ids: ids.length });
  }
  if (ids.length === 0) return null;

  const pages = source.getPages();
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const blocksByPage = new Map<string, Set<string>>();
  const scannedPaths: string[] = [];
  const detected: Flashcard[] = [];
  for (const id of ids) {
    const parsed = parseIndexedCardId(id);
    if (!parsed) continue;
    let blockIds = blocksByPage.get(parsed.pagePath);
    if (!blockIds) {
      blockIds = new Set<string>();
      blocksByPage.set(parsed.pagePath, blockIds);
    }
    blockIds.add(parsed.blockId);
  }
  for (const [pagePath, blockIds] of blocksByPage) {
    const page = byPath.get(pagePath);
    if (!page) continue;
    scannedPaths.push(pagePath);
    // Escanear cada página una sola vez: varias tarjetas de la misma nota
    // comparten su árbol y reescanearlo por bloque multiplica el trabajo.
    // Un bloque puede producir varias tarjetas de oclusión, así que se
    // conservan todas las coincidencias de los IDs indexados.
    const fromPage = manager.scanPages([page]).filter((card) => blockIds.has(card.blockId));
    detected.push(...fromPage);
  }
  if (detected.length === 0) return null;

  if (import.meta.env.DEV) {
    console.info("[chasqui] cola desde índice", {
      notasEscaneadas: scannedPaths.length,
      tarjetas: detected.length,
    });
  }
  if (!shouldApply()) return null;
  manager.setDetectedCards(detected, order, preserve);
  return detected;
}
