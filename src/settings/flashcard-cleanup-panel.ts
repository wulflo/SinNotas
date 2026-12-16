/**
 * Borrado de propiedades FSRS y de marcadores de flashcards del panel Avanzado
 * de Ajustes (Desktop), con sus selectores paginados de notas y mazos.
 *
 * Se extrajo de `desktop.ts` con un `Host` para la bóveda, el gestor y el
 * refresco de las vistas.
 */
import { translate } from "../i18n";
import type { Flashcard, PageData } from "../types";
import type { FSRSParameters } from "../editor/fsrs";
import { getAllBlocksFlat } from "../editor/tree-engine";
import { isFlashcardBlockContent, removeFlashcardMarkers } from "../editor/flashcard-markers";
import {
  createFlashcardScopePicker,
  type FlashcardScopePicker,
} from "../views/flashcard-scope-picker";
import type { FlashcardsManager, FlashcardReviewOrder } from "../views/flashcards-manager";
import { runFlashcardMaintenance } from "../views/flashcard-maintenance";
import { syncCustomSelect } from "../views/custom-select";
import { migrateSelect } from "../views/custom-select";

export interface FlashcardCleanupPanelHost {
  getPages(): PageData[];
  getManager(): FlashcardsManager;
  getCurrentPage(): PageData;
  setCurrentPage(page: PageData): void;
  savePage(page: PageData): Promise<void>;
  renderEditor(): void;
  renderSidebar(): void;
  renderFlashcardExplorer(): void;
  isExplorerActive(): boolean;
  isFlashcardsView(): boolean;
  startFlashcardsSession(): void;
  clearDueRecheck(): void;
  invalidateChasquiIndex(): void;
  invalidateLoader(): void;
  purgeCards(ids: string[]): void;
  pageDeckFSRSSettings(page: PageData): FSRSParameters | undefined;
  getReviewOrder(): FlashcardReviewOrder;
  confirmAction(message: string, confirmLabel: string): Promise<boolean>;
  showToast(message: string): void;
}

let host: FlashcardCleanupPanelHost | null = null;

function getHost(): FlashcardCleanupPanelHost {
  if (!host) throw new Error("flashcard-cleanup-panel: falta configureFlashcardCleanupPanel()");
  return host;
}

let fsrsClearTargetSelect: HTMLSelectElement;
let fsrsClearCardRow: HTMLElement;
let btnClearFsrsProperties: HTMLButtonElement;
let fsrsClearStatus: HTMLElement;
let flashcardClearTargetSelect: HTMLSelectElement | null;
let flashcardClearPickerRow: HTMLElement;
let btnClearAllFlashcards: HTMLButtonElement;
let clearAllFlashcardsStatus: HTMLElement;
let fsrsClearPicker: FlashcardScopePicker;
let flashcardClearPicker: FlashcardScopePicker;

export function configureFlashcardCleanupPanel(next: FlashcardCleanupPanelHost): void {
  host = next;
  fsrsClearTargetSelect = document.getElementById("fsrs-clear-target") as HTMLSelectElement;
  fsrsClearCardRow = document.getElementById("fsrs-clear-card-row") as HTMLElement;
  btnClearFsrsProperties = document.getElementById("btn-clear-fsrs-properties") as HTMLButtonElement;
  fsrsClearStatus = document.getElementById("fsrs-clear-status") as HTMLElement;
  flashcardClearTargetSelect = document.getElementById("flashcard-clear-target") as HTMLSelectElement | null;
  flashcardClearPickerRow = document.getElementById("flashcard-clear-picker-row") as HTMLElement;
  btnClearAllFlashcards = document.getElementById("btn-clear-all-flashcards") as HTMLButtonElement;
  clearAllFlashcardsStatus = document.getElementById("clear-all-flashcards-status") as HTMLElement;

  fsrsClearPicker = createFlashcardScopePicker({
    listId: "fsrs-clear-picker-list",
    searchId: "fsrs-clear-search",
    paginationId: "fsrs-clear-pagination",
    prevId: "fsrs-clear-prev",
    nextId: "fsrs-clear-next",
    infoId: "fsrs-clear-page-info",
    statusId: "fsrs-clear-selection-status",
    emptyStatus: "Ninguna nota seleccionada. Marca notas o mazos para borrar sus propiedades FSRS.",
  });

  flashcardClearPicker = createFlashcardScopePicker({
    listId: "flashcard-clear-picker-list",
    searchId: "flashcard-clear-search",
    paginationId: "flashcard-clear-pagination",
    prevId: "flashcard-clear-prev",
    nextId: "flashcard-clear-next",
    infoId: "flashcard-clear-page-info",
    statusId: "flashcard-clear-selection-status",
    emptyStatus: "Ninguna nota seleccionada. Marca notas o mazos para quitar sus marcadores de flashcard.",
  });

  flashcardClearTargetSelect?.addEventListener("change", () => {
    const selected = flashcardClearTargetSelect!.value === "selected";
    flashcardClearPickerRow.hidden = !selected;
    if (selected) flashcardClearPicker.render();
    syncCustomSelect(flashcardClearTargetSelect!);
  });

  fsrsClearTargetSelect.addEventListener("change", () => {
    fsrsClearCardRow.hidden = fsrsClearTargetSelect.value !== "one";
    if (fsrsClearTargetSelect.value === "one") fsrsClearPicker.render();
    syncCustomSelect(fsrsClearTargetSelect);
  });
  migrateSelect(fsrsClearTargetSelect);
  if (flashcardClearTargetSelect) migrateSelect(flashcardClearTargetSelect);

  btnClearFsrsProperties.addEventListener("click", () => {
    void clearFsrsProperties();
  });
  btnClearAllFlashcards.addEventListener("click", () => {
    void clearAllFlashcardMarkers();
  });
}

async function clearFsrsProperties(): Promise<void> {
  const h = getHost();
  const manager = h.getManager();
  const all = fsrsClearTargetSelect.value !== "one";
  let selectedCards: Flashcard[] | undefined;
  if (!all) {
    selectedCards = manager.getAllCards().filter((card) =>
      fsrsClearPicker.selectedTitles.has(card.pageTitle)
    );
    if (selectedCards.length === 0) {
      fsrsClearStatus.textContent = translate(
        "No hay tarjetas detectadas en las notas seleccionadas."
      );
      return;
    }
  }
  const target = all
    ? translate("todas las tarjetas")
    : `${selectedCards?.length ?? 0} ${translate("tarjeta(s) de las notas seleccionadas")}`;
  const confirmed = await h.confirmAction(
    `Se borrarán las propiedades FSRS de ${target}. Las tarjetas volverán a ser nuevas; el texto no se modifica. El proceso se hace por lotes. ¿Continuar?`,
    "Borrar propiedades FSRS"
  );
  if (!confirmed) return;

  btnClearFsrsProperties.disabled = true;
  fsrsClearStatus.textContent = translate("Procesando...");
  try {
    const result = await runFlashcardMaintenance({
      action: "reset",
      parameters: manager.getFSRSParameters(),
      resolveDeckParameters: h.pageDeckFSRSSettings,
      pages: h.getPages(),
      manager,
      cards: selectedCards,
      // propagateError: el informe debe contar solo páginas realmente escritas.
      savePage: (page) => h.savePage(page),
      // F6.4: reset FSRS purga del ring esas tarjetas; no toca stats.
      purgeCards: (ids) => h.purgeCards(ids),
      onProgress: (progress) => {
        fsrsClearStatus.textContent = `${translate("Tarjetas procesadas:")} ${progress.processed}/${progress.total} · ${progress.updatedCards} ${translate("actualizadas")}`;
      },
    });
    if (result.cancelled) {
      fsrsClearStatus.textContent = translate("Recálculo cancelado.");
      return;
    }
    if (result.updatedCards > 0) {
      h.invalidateChasquiIndex();
      h.clearDueRecheck();
      manager.scanVault(h.getPages(), h.getReviewOrder());
      if (h.isFlashcardsView()) h.startFlashcardsSession();
      h.renderFlashcardExplorer();
    }
    fsrsClearStatus.textContent = `${translate("Propiedades FSRS borradas de")} ${result.updatedCards} ${translate("tarjeta(s).")}`;
    h.showToast(fsrsClearStatus.textContent);
  } catch (error) {
    console.error("No se pudieron borrar las propiedades FSRS:", error);
    fsrsClearStatus.textContent = translate("No se pudieron actualizar las propiedades de las tarjetas.");
  } finally {
    btnClearFsrsProperties.disabled = false;
  }
}

async function clearAllFlashcardMarkers(): Promise<void> {
  const h = getHost();
  const bySelection = flashcardClearTargetSelect?.value === "selected";
  const selected = bySelection ? flashcardClearPicker.selectedTitles : null;
  if (bySelection && (!selected || selected.size === 0)) {
    clearAllFlashcardsStatus.textContent = translate(
      "Selecciona al menos una nota o un mazo antes de quitar los marcadores."
    );
    return;
  }
  const targetText = bySelection
    ? `${selected?.size ?? 0} ${translate("notas seleccionadas")}`
    : translate("todas las notas del vault");
  const confirmed = await h.confirmAction(
    `Se quitarán los marcadores de flashcards de ${targetText} (#card, resaltados ==…==, cloze, separadores :: y datos de repaso). El contenido y la jerarquía de los bullets se conservarán. ¿Continuar?`,
    "Eliminar flashcards"
  );
  if (!confirmed) return;

  const pages = h.getPages().filter(
    (page) => !selected || selected.has(page.title)
  );
  let removed = 0;
  pages.forEach((page) => {
    getAllBlocksFlat(page.blocks).forEach((block) => {
      if (!isFlashcardBlockContent(block.content)) return;
      const next = removeFlashcardMarkers(block.content);
      if (next === block.content) return;
      block.content = next;
      removed += 1;
    });
  });

  if (removed === 0) {
    clearAllFlashcardsStatus.textContent = bySelection
      ? "No se encontraron flashcards en las notas seleccionadas."
      : "No se encontraron flashcards en el vault.";
    h.showToast(clearAllFlashcardsStatus.textContent);
    return;
  }

  btnClearAllFlashcards.disabled = true;
  clearAllFlashcardsStatus.textContent = "Guardando notas…";
  try {
    await Promise.all(pages.map((page) => h.savePage(page)));
    const currentPage = h.getCurrentPage();
    if (currentPage) {
      h.setCurrentPage(h.getPages().find((page) => page.title === currentPage.title) || currentPage);
      h.renderEditor();
    }
    h.invalidateLoader();
    h.renderSidebar();
    if (h.isExplorerActive()) {
      h.renderFlashcardExplorer();
    } else if (h.isFlashcardsView()) {
      // invalidate() no notifica al manager: la sesión ya abierta seguía con
      // las tarjetas borradas y permitía calificarlas sin guardar nada.
      h.startFlashcardsSession();
    }
    clearAllFlashcardsStatus.textContent = `Se quitaron los marcadores de ${removed} flashcard(s).`;
    h.showToast(`Flashcards eliminadas: ${removed}.`);
  } catch (error) {
    console.error("No se pudieron guardar las notas tras eliminar las flashcards:", error);
    clearAllFlashcardsStatus.textContent = "No se pudieron guardar todos los cambios.";
    h.showToast("No se pudieron guardar todos los cambios. Revisa la consola.");
  } finally {
    btnClearAllFlashcards.disabled = false;
  }
}
