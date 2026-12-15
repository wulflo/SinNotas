/**
 * Acciones por lotes del Listado de tarjetas: suspender/reactivar y eliminar
 * marcadores. Extraídas de `desktop.ts` con un `Host` para probarlas sin la UI.
 */
import {
  clearSuspendedBlock,
  clearSuspendedFrontmatter,
  markSuspendedBlock,
} from "../editor/leech";
import { isFlashcardBlockContent, removeFlashcardMarkers } from "../editor/flashcard-markers";
import { findNodeLocation } from "../editor/tree-engine";
import { translate } from "../i18n";
import type { BlockNode, Flashcard, PageData } from "../types";

export interface ExplorerActionsHost {
  getPages(): PageData[];
  savePage(page: PageData): Promise<void>;
  /** Invalida índices y repinta el Listado tras cambiar suspensiones. */
  afterSuspendChange(): void;
  /** Reconstruye la sesión de repaso. */
  restartSession(): void;
  /** Invalida índices y relanza el escaneo tras eliminar tarjetas. */
  afterDelete(): void;
  /** Quita del bloque la región de oclusión de la tarjeta. */
  removeOcclusionMarker(content: string, card: Flashcard): string;
  showToast(message: string): void;
}

/** Suspende o reactiva varias tarjetas agrupando el guardado por nota. */
export async function setCardsSuspended(
  cards: readonly Flashcard[],
  suspended: boolean,
  host: ExplorerActionsHost
): Promise<void> {
  const touched = new Map<string, PageData>();
  const previousContent = new Map<BlockNode, string>();
  const previousFrontmatter = new Map<string, string[] | undefined>();
  for (const card of cards) {
    const page = host.getPages().find((candidate) => candidate.title === card.pageTitle);
    if (!page) continue;
    const location = findNodeLocation(page.blocks, card.blockId);
    if (!location) continue;
    const node = location.parentList[location.index];
    if (!previousContent.has(node)) previousContent.set(node, node.content);
    node.content = suspended ? markSuspendedBlock(node.content) : clearSuspendedBlock(node.content);
    if (!suspended) {
      if (!previousFrontmatter.has(page.id)) previousFrontmatter.set(page.id, page.frontmatter);
      page.frontmatter = clearSuspendedFrontmatter(page.frontmatter);
    }
    touched.set(page.id, page);
  }
  if (touched.size === 0) return;
  try {
    for (const page of touched.values()) await host.savePage(page);
    host.afterSuspendChange();
    host.restartSession();
    host.showToast(
      suspended
        ? translate(cards.length > 1 ? "Tarjetas suspendidas." : "Tarjeta suspendida.")
        : translate(cards.length > 1 ? "Tarjetas reactivadas." : "Tarjeta reactivada.")
    );
  } catch (error) {
    previousContent.forEach((content, node) => {
      node.content = content;
    });
    for (const page of touched.values()) {
      if (previousFrontmatter.has(page.id)) {
        page.frontmatter = previousFrontmatter.get(page.id);
      }
    }
    console.error("No se pudo cambiar la suspensión de la tarjeta:", error);
    host.showToast(translate("No se pudo cambiar la suspensión de la tarjeta."));
    host.afterSuspendChange();
  }
}

/** Elimina una o varias tarjetas quitando sus marcadores, sin borrar el texto. */
export async function deleteFlashcards(
  cards: readonly Flashcard[],
  host: ExplorerActionsHost
): Promise<void> {
  const touched = new Map<string, PageData>();
  for (const card of cards) {
    const page = host.getPages().find((candidate) => candidate.title === card.pageTitle);
    if (!page) continue;
    const location = findNodeLocation(page.blocks, card.blockId);
    if (!location) continue;
    const node = location.parentList[location.index];
    const next =
      card.cardType === "image-occlusion" && card.imageOcclusion
        ? host.removeOcclusionMarker(node.content, card)
        : isFlashcardBlockContent(node.content)
          ? removeFlashcardMarkers(node.content)
          : node.content;
    if (next === node.content) continue;
    node.content = next;
    touched.set(page.id, page);
  }
  if (touched.size === 0) {
    host.showToast(translate("No se pudieron quitar los marcadores de la tarjeta."));
    return;
  }
  try {
    for (const page of touched.values()) await host.savePage(page);
    host.afterDelete();
    host.showToast(
      translate(
        cards.length > 1
          ? "Tarjetas eliminadas; el contenido se conservó."
          : "Tarjeta eliminada; el contenido se conservó."
      )
    );
  } catch (error) {
    console.error("No se pudo eliminar la tarjeta:", error);
    host.showToast(translate("No se pudo guardar el cambio en el vault."));
  }
}
