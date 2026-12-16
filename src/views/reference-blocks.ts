/**
 * Bloques de una nota de referencia: render saneado y edición en línea con el
 * mismo modelo que la nota en foco (Markdown crudo mientras se edita y
 * operaciones de árbol compartidas).
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para no depender del estado
 * global del editor principal.
 */
import type { BlockNode, PageData } from "../types";
import {
  getCaretOffset,
  serializeEditorContent,
  setCaretOffset,
  setVisibleBlockContent,
} from "../editor/content-editable";
import { splitBlockProperties } from "../editor/flashcard-markers";
import { statusIcon } from "../ui/status-icons";
import { renderMarkdownToHtml, sanitizeHtml } from "../editor/markdown";
import {
  deleteOrMergeBlock,
  findNodeLocation,
  indentBlock,
  outdentBlock,
  splitBlock,
} from "../editor/tree-engine";

export interface ReferenceBlocksHost {
  translate(text: string): string;
  /** Guardado diferido mientras se escribe. */
  scheduleSave(page: PageData): void;
  /** Guardado inmediato tras una operación estructural. */
  save(page: PageData): Promise<void>;
  /** Vuelca los guardados pendientes al salir del bloque. */
  flushSaves(): Promise<void>;
  /** Reconstruye las ranuras de referencia. */
  renderSlots(): void;
}

/** Cursor pendiente tras una operación estructural en una referencia. */
let referenceCursor: { pageId: string; blockId: string; offset: number } | null = null;

/** Elemento editable de un bloque de referencia (por id estable). */
function referenceBlockElement(blockId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `.reference-block-content[data-block-id="${CSS.escape(blockId)}"]`
  );
}

/** Vista formateada y saneada del bloque (fuera de edición). */
function paintReferenceBlock(content: HTMLElement, node: BlockNode): void {
  content.innerHTML = sanitizeHtml(
    renderMarkdownToHtml(splitBlockProperties(node.content).text)
  );
}

/**
 * Convierte un bloque de referencia en editor de texto con el mismo modelo que
 * la nota en foco: Markdown crudo mientras se edita, guardado por la ruta del
 * vault y operaciones de árbol compartidas (Enter, Tab, Backspace).
 */
function mountReferenceBlockEditor(
  content: HTMLElement,
  node: BlockNode,
  page: PageData,
  host: ReferenceBlocksHost,
  offset?: number
): void {
  if (content.dataset.editing === "true") return;
  content.dataset.editing = "true";
  content.contentEditable = "true";
  content.spellcheck = false;
  content.setAttribute("role", "textbox");
  content.setAttribute("aria-multiline", "true");
  content.textContent = splitBlockProperties(node.content).text;
  content.focus();
  setCaretOffset(content, offset ?? content.textContent.length);

  const controller = new AbortController();
  const { signal } = controller;
  content.addEventListener(
    "input",
    () => {
      setVisibleBlockContent(node, serializeEditorContent(content));
      host.scheduleSave(page);
    },
    { signal }
  );
  content.addEventListener(
    "paste",
    (event) => {
      event.preventDefault();
      const text = event.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    },
    { signal }
  );
  content.addEventListener(
    "keydown",
    (event) => handleReferenceBlockKeyDown(event, page, node, content, host),
    { signal }
  );
  content.addEventListener(
    "blur",
    () => {
      controller.abort();
      content.dataset.editing = "false";
      content.contentEditable = "false";
      content.setAttribute("role", "button");
      void host.flushSaves();
      paintReferenceBlock(content, node);
    },
    { signal }
  );
}

/** Restaura foco y cursor tras reconstruir las ranuras. */
function focusReferenceBlock(
  page: PageData,
  blockId: string,
  offset: number,
  host: ReferenceBlocksHost
): void {
  referenceCursor = { pageId: page.id, blockId, offset };
  requestAnimationFrame(() => {
    const cursor = referenceCursor;
    if (!cursor || cursor.blockId !== blockId) return;
    referenceCursor = null;
    const element = referenceBlockElement(blockId);
    const location = findNodeLocation(page.blocks, blockId);
    if (!element || !location) return;
    mountReferenceBlockEditor(element, location.parentList[location.index], page, host, offset);
  });
}

/** Enter/Tab/Backspace con las mismas operaciones de árbol del editor. */
function handleReferenceBlockKeyDown(
  event: KeyboardEvent,
  page: PageData,
  node: BlockNode,
  editor: HTMLElement,
  host: ReferenceBlocksHost
): void {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    const result = splitBlock(page.blocks, node.id, getCaretOffset(editor));
    if (!result) return;
    page.blocks = result.newTree;
    void host.save(page);
    host.renderSlots();
    focusReferenceBlock(page, result.newBlockId, 0, host);
    return;
  }
  if (event.key === "Tab") {
    event.preventDefault();
    const offset = getCaretOffset(editor);
    const tree = event.shiftKey
      ? outdentBlock(page.blocks, node.id)
      : indentBlock(page.blocks, node.id);
    if (!tree) return;
    page.blocks = tree;
    void host.save(page);
    host.renderSlots();
    focusReferenceBlock(page, node.id, offset, host);
    return;
  }
  if (event.key === "Backspace" && getCaretOffset(editor) === 0) {
    event.preventDefault();
    const result = deleteOrMergeBlock(page.blocks, node.id);
    if (!result) return;
    page.blocks = result.newTree;
    void host.save(page);
    host.renderSlots();
    if (result.targetFocusId) {
      focusReferenceBlock(page, result.targetFocusId, result.cursorOffset, host);
    }
  }
}

/** Pinta una nota como texto enriquecido; doble clic (o Enter) edita el bloque. */
export function renderReferenceBlocks(
  nodes: BlockNode[],
  container: HTMLElement,
  page: PageData,
  host: ReferenceBlocksHost,
  depth = 0
): void {
  nodes.forEach((node) => {
    const wrapper = document.createElement("div");
    wrapper.className = "reference-block";
    wrapper.style.setProperty("--reference-depth", String(Math.min(depth, 12)));

    if (node.type === "image") {
      const image = document.createElement("div");
      image.className = "reference-block-image";
      image.replaceChildren(
        statusIcon("image"),
        document.createTextNode(` ${node.imageAlt?.trim() || "Imagen"}`)
      );
      wrapper.appendChild(image);
    } else {
      const content = document.createElement("div");
      content.className = "reference-block-content markdown-rendered";
      content.dataset.blockId = node.id;
      content.dataset.placeholder = host.translate("Escribe algo...");
      paintReferenceBlock(content, node);
      content.tabIndex = 0;
      content.setAttribute("role", "button");
      content.setAttribute("aria-label", host.translate("Editar bloque de referencia"));
      content.title = host.translate("Doble clic para editar");
      content.addEventListener("click", () => mountReferenceBlockEditor(content, node, page, host));
      content.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== "F2") return;
        if (content.dataset.editing === "true") return;
        event.preventDefault();
        mountReferenceBlockEditor(content, node, page, host);
      });
      wrapper.appendChild(content);
    }

    if (node.children.length > 0) {
      const children = document.createElement("div");
      children.className = "reference-children";
      renderReferenceBlocks(node.children, children, page, host, depth + 1);
      if (children.childElementCount > 0) wrapper.appendChild(children);
    }

    if (wrapper.childElementCount > 0) container.appendChild(wrapper);
  });
}
