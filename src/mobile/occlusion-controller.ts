/**
 * Apertura, guardado y cierre del editor de oclusiones de Mobile.
 * Extraído de `review-app.ts` como controlador con un `Host` explícito.
 */
import {
  assignOcclusionGroupIds,
  parseOcclusionMode,
  replaceImageOcclusionsInContent,
  setOcclusionModeInContent,
} from "../editor/image-occlusion";
import { findNodeLocation } from "../editor/tree-engine";
import { translate } from "../i18n";
import type { BlockNode, Flashcard, PageData } from "../types";
import { MobileOcclusionEditor } from "./occlusion-editor";
import { cloneOcclusionRegion } from "./review-helpers";

export interface OcclusionContext {
  cardId: string;
  pageId: string;
  blockId: string;
}

export interface OcclusionHost {
  getPages(): PageData[];
  savePage(page: PageData): Promise<void>;
  /** Registra el estado previo en el historial de la nota. */
  captureHistory(page: PageData): void;
  isRevealed(): boolean;
  /** Refresca la tarjeta tras guardar la oclusión. */
  refreshCard(cardId: string, revealed: boolean): void;
  clearDueRecheck(): void;
  render(): void;
  setBusy(busy: boolean): void;
  showToast(message: string): void;
  syncOverlayState(): void;
  getEditorHost(): HTMLElement;
  getEditorContainer(): HTMLElement;
  getSaveButton(): HTMLButtonElement;
  findReviewTarget(card: Flashcard): { page: PageData; block: BlockNode } | null;
  resolveImageUrl(source?: string): Promise<string | null>;
}

export class OcclusionEditorController {
  private editor: MobileOcclusionEditor | null = null;
  private context: OcclusionContext | null = null;

  constructor(private readonly host: OcclusionHost) {}

  open(card: Flashcard): void {
    if (!card.imageOcclusion) {
      this.host.showToast(translate("Esta tarjeta de imagen no tiene una oclusión editable."));
      return;
    }
    const target = this.host.findReviewTarget(card);
    if (!target) {
      this.host.showToast(translate("No se encontró el bloque de la tarjeta."));
      return;
    }
    const { page } = target;
    const sourceRegions = card.occlusionAllRegions?.length
      ? card.occlusionAllRegions
      : card.imageOcclusions?.length
        ? card.imageOcclusions
        : [card.imageOcclusion];
    const regions = sourceRegions.map(cloneOcclusionRegion);
    const mode = parseOcclusionMode(target.block.content);
    const source = card.imageSource || card.imageOcclusion.source;

    // Contexto para guardar (idéntico al flujo de escritorio, sin región única).
    this.context = { cardId: card.id, pageId: page.id, blockId: card.blockId };

    this.editor?.destroy();
    this.editor = null;
    const container = this.host.getEditorContainer();
    this.host.getEditorHost().replaceChildren();
    container.hidden = false;
    this.host.syncOverlayState();

    this.editor = new MobileOcclusionEditor(this.host.getEditorHost(), {
      regions,
      mode,
      source,
      resolveImageUrl: (imageSource) => this.host.resolveImageUrl(imageSource),
      onSave: () => {
        void this.save();
      },
      onCancel: () => this.close(),
      onError: (message) => this.host.showToast(message),
    });
  }

  async save(): Promise<void> {
    const context = this.context;
    const editor = this.editor;
    if (!context || !editor) return;
    const page = this.host.getPages().find((candidate) => candidate.id === context.pageId);
    if (!page) {
      this.host.showToast(translate("La nota ya no está disponible."));
      return;
    }
    const location = findNodeLocation(page.blocks, context.blockId);
    if (!location) {
      this.host.showToast(translate("No se encontró el bloque de la tarjeta."));
      return;
    }

    const block = location.parentList[location.index];
    const previousContent = block.content;
    const regionsToSave = assignOcclusionGroupIds(editor.getRegions().map(cloneOcclusionRegion));
    const withRegions = replaceImageOcclusionsInContent(block.content, regionsToSave);
    const updatedContent = setOcclusionModeInContent(withRegions, editor.getMode());
    if (updatedContent === block.content) {
      this.close();
      this.host.showToast(translate("La oclusión no cambió."));
      return;
    }
    block.content = updatedContent;

    const saveButton = this.host.getSaveButton();
    saveButton.disabled = true;
    this.host.setBusy(true);
    try {
      await this.host.savePage(page);
      this.host.captureHistory(page);
      const revealed = this.host.isRevealed();
      this.host.clearDueRecheck();
      this.host.refreshCard(context.cardId, revealed);
      this.close();
      this.host.render();
      this.host.showToast(translate("Oclusión guardada. Propiedades y nota intactas."));
    } catch (error) {
      block.content = previousContent;
      console.error("No se pudo guardar la oclusión:", error);
      this.host.showToast(
        translate("No se pudo guardar la oclusión. Revisa los permisos de la bóveda.")
      );
    } finally {
      saveButton.disabled = false;
      this.host.setBusy(false);
    }
  }

  close(): void {
    this.editor?.destroy();
    this.editor = null;
    this.context = null;
    this.host.getEditorContainer().hidden = true;
    this.host.getEditorHost().replaceChildren();
    this.host.syncOverlayState();
  }
}
