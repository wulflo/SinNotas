/**
 * Deshacer/rehacer de un repaso concreto en Mobile: localiza la tarjeta,
 * comprueba que su programación no cambió y aplica el snapshot anterior o
 * posterior. Extraído de `review-app.ts`.
 */
import type { ReviewProgressEvent } from "../store/review-progress";
import { translate } from "../i18n";
import type { BlockNode, PageData } from "../types";
import { locateReviewBlock as locateReviewBlockShared } from "../views/review-target";
import {
  FlashcardsManager,
  type CardScheduleSnapshot,
} from "../views/flashcards-manager";

export interface ReviewSnapshotHost {
  getPages(): PageData[];
  savePage(page: PageData): Promise<void>;
  showToast(message: string): void;
  /** Reinicia el historial de la nota tras aplicar el snapshot. */
  resetHistory(page: PageData): void;
}

/** Localiza el bloque de la tarjeta del evento por título y snapshot. */
export function locateReviewBlock(
  event: ReviewProgressEvent,
  pages: PageData[],
  expected?: CardScheduleSnapshot
): { page: PageData; block: BlockNode } | null {
  return locateReviewBlockShared(event, pages, {
    findPageByTitle: (title) => pages.find((candidate) => candidate.title === title),
    expected,
  });
}

/**
 * Aplica el snapshot del evento en la dirección indicada.
 * Devuelve false (con aviso) si no encuentra la tarjeta, si cambió en otro
 * dispositivo o si falla el guardado (revirtiendo el contenido).
 */
export async function applyReviewSnapshot(
  event: ReviewProgressEvent,
  direction: "undo" | "redo",
  host: ReviewSnapshotHost
): Promise<boolean> {
  const expected = direction === "undo" ? event.after : event.before;
  const next = direction === "undo" ? event.before : event.after;
  const target = locateReviewBlock(event, host.getPages(), expected);
  if (!target) {
    host.showToast(translate("No se encontró la tarjeta del último repaso."));
    return false;
  }
  const current = FlashcardsManager.readScheduleSnapshot(target.block.content);
  if (!FlashcardsManager.scheduleSnapshotsEqual(current, expected)) {
    host.showToast(
      "La tarjeta cambió en otro dispositivo o nota; no se puede aplicar ese repaso."
    );
    return false;
  }

  const previousContent = target.block.content;
  target.block.content = FlashcardsManager.applyScheduleSnapshot(target.block.content, next);
  try {
    await host.savePage(target.page);
    host.resetHistory(target.page);
    return true;
  } catch (error) {
    target.block.content = previousContent;
    console.error("No se pudo guardar el cambio de repaso:", error);
    host.showToast(translate("No se pudo guardar el cambio de repaso."));
    return false;
  }
}
