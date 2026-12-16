import { statusIcon } from "../ui/status-icons";
/**
 * Hoja de edición de tarjeta de Mobile: abre el minieditor de la tarjeta
 * actual, mantiene la copia de trabajo y la vuelca antes de guardar.
 * Extraída de `review-app.ts`.
 */
import { translate } from "../i18n";
import type { BlockNode, Flashcard, FlashcardType, PageData } from "../types";
import {
  applyCardMiniEditor,
  cardMiniEditorRows,
  changeCardMiniEditorIndent,
  createCardMiniEditorTextarea,
  resizeCardMiniEditorTextarea,
  type CardMiniEditorRow,
} from "../views/card-mini-editor";
import { FlashcardsManager } from "../views/flashcards-manager";

export interface CardEditorRefs {
  questionField: HTMLElement;
  textField: HTMLElement;
  questionInput: HTMLTextAreaElement;
  textInput: HTMLTextAreaElement;
  childrenField: HTMLElement;
  cardEditorRows: HTMLElement;
  editor: HTMLElement;
}

export interface CardEditingState {
  cardId: string;
  pageId: string;
  blockId: string;
  cardType: FlashcardType;
}

export interface CardEditorHost {
  refs: CardEditorRefs;
  root: HTMLElement;
  isBusy(): boolean;
  isHistoryActionInFlight(): boolean;
  getCurrentCard(): Flashcard | null;
  findTarget(card: Flashcard): { page: PageData; block: BlockNode } | null;
  openOcclusionEditor(card: Flashcard): void;
  syncOverlayState(): void;
}

export class CardEditorSheet {
  private block: BlockNode | null = null;
  private rows: CardMiniEditorRow[] = [];
  private editing: CardEditingState | null = null;

  constructor(private readonly host: CardEditorHost) {}

  getEditing(): CardEditingState | null {
    return this.editing;
  }

  /** Copia de trabajo ya commiteada (tras `commitRows`). */
  getBlock(): BlockNode | null {
    return this.block;
  }

  fields(): { question: string; text: string } {
    return {
      question: this.host.refs.questionInput.value,
      text: this.host.refs.textInput.value,
    };
  }

  /** Vuelca campos y filas en la copia de trabajo antes de guardar o indentar. */
  commitRows(): void {
    if (!this.block || !this.editing) return;
    this.block = applyCardMiniEditor(
      this.block,
      this.editing.cardType,
      this.fields(),
      this.rows
    );
  }

  open(): void {
    if (this.host.isBusy() || this.host.isHistoryActionInFlight()) return;
    const card = this.host.getCurrentCard();
    if (!card) return;
    if (card.cardType === "image-occlusion") {
      this.host.openOcclusionEditor(card);
      return;
    }
    const target = this.host.findTarget(card);
    if (!target) return;
    const { page, block } = target;
    const { refs } = this.host;

    const fields = FlashcardsManager.readEditableFields(block.content, card.cardType);
    const isBasic = card.cardType === "basic";
    refs.questionField.hidden = !isBasic;
    // En cloze el bullet de la card se edita en el minieditor, junto a sus hijos.
    refs.textField.hidden = true;
    refs.questionInput.value = fields.question;
    refs.textInput.value = fields.text;
    this.block = block;
    this.renderRows(!isBasic);

    this.editing = {
      cardId: card.id,
      pageId: page.id,
      blockId: card.blockId,
      cardType: card.cardType,
    };
    refs.editor.hidden = false;
    this.host.root.classList.add("has-editor");
    this.autoGrow();
    const firstInput = refs.questionInput;
    window.setTimeout(() => {
      firstInput.focus();
      try {
        firstInput.setSelectionRange(firstInput.value.length, firstInput.value.length);
      } catch {
        // Algunos WebViews no permiten fijar la selección en un textarea oculto.
      }
      this.autoGrow();
    }, 30);
  }

  close(): void {
    this.editing = null;
    this.block = null;
    this.rows = [];
    this.host.refs.cardEditorRows.replaceChildren();
    this.host.refs.editor.hidden = true;
    this.host.syncOverlayState();
  }

  private renderRows(includeRoot: boolean): void {
    if (!this.block) return;
    const { refs } = this.host;
    this.rows = cardMiniEditorRows(this.block, includeRoot);
    refs.childrenField.hidden = this.rows.length === 0;
    refs.cardEditorRows.replaceChildren();
    this.rows.forEach((row) => {
      const line = document.createElement("div");
      line.className = "mobile-card-editor-row";
      line.style.setProperty("--card-edit-depth", String(row.depth));

      const textarea = createCardMiniEditorTextarea(row, `${translate("Bullet")} ${row.depth + 1}`);

      const actions = document.createElement("div");
      actions.className = "mobile-card-editor-row-actions";
      if (!row.isImage && row.depth > 0) {
        (["in", "out"] as const).forEach((direction) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "mobile-icon-button";
          button.appendChild(statusIcon(direction === "in" ? "indentIn" : "indentOut"));
          button.title = translate(direction === "in" ? "Indentar" : "Desindentar");
          button.setAttribute("aria-label", button.title);
          button.addEventListener("click", () => {
            this.commitRows();
            if (!this.block) return;
            this.block = changeCardMiniEditorIndent(this.block, row.id, direction);
            this.renderRows(includeRoot);
          });
          actions.appendChild(button);
        });
      }

      line.append(textarea, actions);
      refs.cardEditorRows.appendChild(line);
      resizeCardMiniEditorTextarea(textarea);
    });
  }

  /** Crece con el contenido: el editor de tarjeta no debe truncar el texto. */
  autoGrow(): void {
    for (const field of [this.host.refs.questionInput, this.host.refs.textInput]) {
      if (field.offsetParent === null) continue;
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    }
  }
}
