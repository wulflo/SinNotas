/**
 * Historial de edición de la página Mobile y su deshacer/rehacer, coordinado
 * con el ring de repasos. Extraído de `review-app.ts`.
 */
import { DocumentHistory, type DocumentHistoryEntry } from "../editor/history";
import type { PageData } from "../types";

export interface PageHistoryHost {
  getPages(): PageData[];
  /** Título de la nota de la tarjeta visible (la que reciben los botones). */
  getCurrentCardPageTitle(): string | null;
  isBusy(): boolean;
  isHistoryActionInFlight(): boolean;
  setHistoryActionInFlight(value: boolean): void;
  canUndoReview(): boolean;
  canRedoReview(): boolean;
  /** Deshace el último repaso del ring; true si lo hizo. */
  undoReview(): Promise<boolean>;
  redoReview(): Promise<boolean>;
  getUndoButton(): HTMLButtonElement;
  getRedoButton(): HTMLButtonElement;
  /** Aplica una entrada del historial de página y avisa. */
  applyHistoryEntry(
    page: PageData,
    entry: DocumentHistoryEntry,
    message: string
  ): Promise<void>;
}

export class MobilePageHistory {
  private readonly history = new DocumentHistory();
  private readonly seeded = new Set<string>();

  constructor(private readonly host: PageHistoryHost) {}

  /** Vacía todo (cambio de bóveda). */
  clearAll(): void {
    this.history.clearAll();
    this.seeded.clear();
  }

  /** Siembra el historial de una nota una sola vez. */
  seed(page: PageData): void {
    if (this.seeded.has(page.id)) return;
    this.history.seed(page.id, page.blocks, page.title);
    this.seeded.add(page.id);
  }

  /** Registra el estado actual de la nota como paso nuevo. */
  capture(page: PageData): void {
    this.history.capture(page.id, page.blocks, page.title);
  }

  /** Descarta y vuelve a sembrar (tras un cambio aplicado desde fuera). */
  resetPage(page: PageData): void {
    this.history.clearPage(page.id);
    this.history.seed(page.id, page.blocks, page.title);
    this.seeded.add(page.id);
  }

  /** Descarta el historial de una nota. */
  clearPage(pageId: string): void {
    this.history.clearPage(pageId);
    this.seeded.delete(pageId);
  }

  /** Marca el estado actual como ya aplicado (sin crear paso nuevo). */
  markApplied(page: PageData): void {
    this.history.markApplied(page.id, page.blocks, page.title);
  }

  /** Página de la tarjeta visible; es la que reciben deshacer/rehacer. */
  currentPage(): PageData | null {
    const title = this.host.getCurrentCardPageTitle();
    if (!title) return null;
    return this.host.getPages().find((page) => page.title === title) ?? null;
  }

  updateButtons(): void {
    const page = this.currentPage();
    const canUndoReview = this.host.canUndoReview();
    const canRedoReview = this.host.canRedoReview();
    const busy = this.host.isBusy() || this.host.isHistoryActionInFlight();
    const undoButton = this.host.getUndoButton();
    const redoButton = this.host.getRedoButton();
    undoButton.disabled = busy || (!canUndoReview && (!page || !this.history.canUndo(page.id)));
    redoButton.disabled = busy || (!canRedoReview && (!page || !this.history.canRedo(page.id)));
    undoButton.title = canUndoReview ? "Deshacer último repaso" : "Deshacer cambio";
    undoButton.setAttribute("aria-label", undoButton.title);
    redoButton.title = canRedoReview ? "Rehacer repaso" : "Rehacer cambio";
    redoButton.setAttribute("aria-label", redoButton.title);
  }

  async undo(): Promise<void> {
    if (this.host.isBusy() || this.host.isHistoryActionInFlight()) return;
    this.host.setHistoryActionInFlight(true);
    this.updateButtons();
    try {
      if (await this.host.undoReview()) return;
      const page = this.currentPage();
      if (!page) return;
      const entry = this.history.undo(page.id, page.blocks, page.title);
      if (!entry) return;
      await this.host.applyHistoryEntry(page, entry, "Cambio deshecho.");
    } finally {
      this.host.setHistoryActionInFlight(false);
      this.updateButtons();
    }
  }

  async redo(): Promise<void> {
    if (this.host.isBusy() || this.host.isHistoryActionInFlight()) return;
    this.host.setHistoryActionInFlight(true);
    this.updateButtons();
    try {
      if (await this.host.redoReview()) return;
      const page = this.currentPage();
      if (!page) return;
      const entry = this.history.redo(page.id, page.blocks, page.title);
      if (!entry) return;
      await this.host.applyHistoryEntry(page, entry, "Cambio rehecho.");
    } finally {
      this.host.setHistoryActionInFlight(false);
      this.updateButtons();
    }
  }
}
