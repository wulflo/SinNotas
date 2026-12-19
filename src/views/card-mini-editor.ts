import type { BlockNode, FlashcardType } from "../types";
import { cloneTree, indentBlock, outdentBlock } from "../editor/tree-engine";
import { FlashcardsManager } from "./flashcards-manager";

/** Una fila del minieditor del bullet que contiene la tarjeta y sus hijos. */
export interface CardMiniEditorRow {
  id: string;
  depth: number;
  text: string;
  isImage: boolean;
}

/**
 * Aplana el subtree de la tarjeta en filas editables. La raíz es el bullet que
 * tiene `#card`; el resto son sus hijos, con la profundidad que marca la
 * indentación visual del minieditor. Las imágenes se muestran como filas de
 * solo lectura para no perder su alt ni su tipo al guardar.
 */
export function cardMiniEditorRows(
  block: BlockNode,
  includeRoot: boolean
): CardMiniEditorRow[] {
  const rows: CardMiniEditorRow[] = [];
  if (includeRoot) {
    const fields = FlashcardsManager.readEditableFields(block.content, "cloze");
    rows.push({ id: block.id, depth: 0, text: fields.text, isImage: false });
  }
  const walk = (nodes: readonly BlockNode[], depth: number): void => {
    nodes.forEach((node) => {
      if (node.type === "image") {
        rows.push({
          id: node.id,
          depth,
          text: node.imageAlt?.trim() || "Imagen",
          isImage: true,
        });
      } else {
        const fields = FlashcardsManager.readEditableFields(node.content, "cloze");
        rows.push({ id: node.id, depth, text: fields.text, isImage: false });
      }
      walk(node.children, depth + 1);
    });
  };
  walk(block.children, 1);
  return rows;
}

/**
 * Devuelve una copia del bullet con el texto editado. Solo toca el contenido:
 * conserva ids, tipo de bloque, propiedades FSRS y la etiqueta `#card` tanto en
 * la raíz como en los hijos (que también pueden tener propiedades).
 */
export function applyCardMiniEditor(
  block: BlockNode,
  cardType: FlashcardType,
  fields: { question: string; text: string },
  rows: readonly Pick<CardMiniEditorRow, "id" | "text" | "isImage">[]
): BlockNode {
  const clone = cloneTree([block])[0];
  const rootRow = rows.find((row) => row.id === block.id && !row.isImage);
  const effectiveFields =
    cardType !== "basic" && rootRow
      ? { ...fields, text: rootRow.text }
      : fields;
  clone.content = FlashcardsManager.applyCardEdit(clone.content, cardType, effectiveFields);
  const edits = new Map(
    rows.filter((row) => !row.isImage && row.id !== block.id).map((row) => [row.id, row.text])
  );
  const walk = (nodes: BlockNode[]): void => {
    nodes.forEach((node) => {
      const text = edits.get(node.id);
      if (text !== undefined && node.type === "text") {
        node.content = FlashcardsManager.applyCardEdit(node.content, "cloze", {
          question: "",
          text,
        });
      }
      walk(node.children);
    });
  };
  walk(clone.children);
  return clone;
}

const MINI_EDITOR_TEXTAREA_MIN_HEIGHT = 44;

/** Ajusta la altura de un textarea del minieditor a su contenido. */
function applyMiniEditorHeight(textarea: HTMLTextAreaElement): void {
  textarea.style.boxSizing = "border-box";
  textarea.style.overflowY = "hidden";
  // border-box evita que el padding se sume dos veces al medir; +2 px cubre
  // el redondeo de line-height que recortaba la última línea de los cloze.
  textarea.style.height = "auto";
  textarea.style.height = `${Math.max(
    textarea.scrollHeight + 2,
    MINI_EDITOR_TEXTAREA_MIN_HEIGHT
  )}px`;
}

let windowResizeInstalled = false;
/** Al cambiar el ancho de la ventana cambia el wrap y la altura fijada queda
 * corta: se reajustan todos los textareas visibles del minieditor. */
function ensureMiniEditorResizeListener(): void {
  if (windowResizeInstalled) return;
  windowResizeInstalled = true;
  window.addEventListener("resize", () => {
    document
      .querySelectorAll<HTMLTextAreaElement>("textarea.card-editor-mini-input")
      .forEach((textarea) => applyMiniEditorHeight(textarea));
  });
}

/**
 * Ajusta la altura de un textarea al contenido para que los bullets hijos con
 * texto largo no se truncen dentro de su propia caja. Debe llamarse después de
 * insertar el textarea en el DOM (donde `scrollHeight` ya es fiable).
 */
export function resizeCardMiniEditorTextarea(textarea: HTMLTextAreaElement): void {
  applyMiniEditorHeight(textarea);
  ensureMiniEditorResizeListener();
  // La primera medida puede haberse hecho antes de que el wrap/fuente o el
  // scrollbar del cuerpo estuvieran listos: repetir dos frames después evita
  // que se corte la última línea o que sobre altura.
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (textarea.isConnected) applyMiniEditorHeight(textarea);
      });
    });
  }
}

/** Textarea de una fila del minieditor, con el mismo cableado en ambas superficies. */
export function createCardMiniEditorTextarea(
  row: CardMiniEditorRow,
  ariaLabel: string
): HTMLTextAreaElement {
  const textarea = document.createElement("textarea");
  textarea.className = "card-editor-mini-input";
  // La altura la marca `resizeCardMiniEditorTextarea`; `rows=2` recortaba el
  // texto de los bullets hijos y dejaba huecos desiguales entre cajas.
  textarea.rows = 1;
  textarea.value = row.text;
  textarea.readOnly = row.isImage;
  textarea.setAttribute("aria-label", ariaLabel);
  textarea.addEventListener("input", () => {
    row.text = textarea.value;
    resizeCardMiniEditorTextarea(textarea);
  });
  return textarea;
}

/** Cambia la indentación de una fila dentro del subtree de la tarjeta. */
export function changeCardMiniEditorIndent(
  block: BlockNode,
  rowId: string,
  direction: "in" | "out"
): BlockNode {
  const tree = [cloneTree([block])[0]];
  const next = direction === "in" ? indentBlock(tree, rowId) : outdentBlock(tree, rowId);
  return next?.[0] ?? block;
}
