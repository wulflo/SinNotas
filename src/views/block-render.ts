/**
 * Render de un bloque del editor de Desktop: fila, viñeta, editor de texto,
 * vista previa Markdown, imágenes, tablas y los eventos del bloque.
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para el estado del
 * editor y las acciones que siguen en la aplicación.
 */
import type { BlockNode, CursorState, PageData } from "../types";
import { isTauri } from "@tauri-apps/api/core";
import {
  findNodeLocation,
  getSelectedBlockRoots,
  moveBlocksTo,
  toggleCollapse,
  toggleTaskStatus,
} from "../editor/tree-engine";
import { isFlashcardBlockContent, splitBlockProperties } from "../editor/flashcard-markers";
import {
  getCaretOffset,
  getRenderedCaretOffset,
  serializeEditorContent,
  setCaretOffset,
  setVisibleBlockContent,
} from "../editor/content-editable";
import { getVisibleBlockContent, splitTaskPrefix, describeQuery, type QueryResult } from "./query-results";
import { sanitizePastedHtmlToMarkdown } from "../editor/paste-sanitizer";
import {
  buildAttachmentMarkdown,
  parseImageAttachment,
  resolveEditedAttachment,
} from "../editor/image-attachment";
import { installTableInteraction } from "./table-cells";
import { hideSlashMenuFor, updateSlashMenu } from "./slash-menu";
import {
  clearBulletSelection,
  getBulletSelection,
  getBulletSelectionAnchorId,
  refreshBulletSelection,
  selectBulletRange,
  setBulletSelection,
  setBulletSelectionAnchorId,
  toggleBulletSelection,
} from "./bullet-selection";
import {
  hideWikilinkAutocomplete,
  hideWikilinkAutocompleteForEditor,
  isWikilinkAutocompleteOpen,
  updateWikilinkAutocomplete,
} from "./wikilink-autocomplete";
import {
  handleQueryAutocompleteEditorBlur,
  isQueryAutocompleteOpen,
  openQueryStarter,
  updateQueryAutocomplete,
} from "./query-autocomplete";
import { renderMathToHtml } from "../editor/math";
import {
  findMarkdownTableRanges,
  type MarkdownTableModel,
  type TableEditAction,
} from "../editor/markdown-table";
import { applyTableEditToBlockTable, selectTableCell } from "./table-cells";
import { createTableToolbar } from "./table-toolbar";
import { translate } from "../i18n";
import { showToast } from "../ui/toast";
import { createCalloutIcon, parseCalloutProperties } from "./callouts";

export interface BlockRenderHost {
  getCurrentPage(): PageData;
  setCurrentPage(page: PageData): void;
  getBlocksContainer(): HTMLElement;
  savePage(page: PageData): Promise<void>;
  scheduleSavePage(page: PageData): void;
  flushPendingSaves(): Promise<void>;
  getPages(): PageData[];
  getPageByTitle(title: string): PageData | undefined;
  getActiveRootPath(): string | null;
  renderBlocks(): void;
  renderMarkdownText(editor: HTMLElement, content: string, isEditing?: boolean): void;
  getCursorState(): CursorState | null;
  setCursorState(state: CursorState | null): void;
  getLastEditorSelection(): { blockId: string; start: number; end: number } | null;
  setLastEditorSelection(selection: { blockId: string; start: number; end: number } | null): void;
  /** Selección nativa dentro del editor, en offsets del bloque. */
  readEditorSelection(editor: HTMLElement, blockId: string): { start: number; end: number } | null;
  /** ¿Los wikilinks del contenido ya están pintados en el editor? */
  wikilinksMatchEditor(editor: HTMLElement, content: string): boolean;
  /** Estado del menú contextual del bloque. */
  setContextBlock(blockId: string, page: PageData): void;
  setContextImageSource(source: string | null): void;
  setContextSelectionRange(range: { start: number; end: number }): void;
  setContextSelection(editor: HTMLElement, blockId: string): void;
  showBlockContextMenu(x: number, y: number): void;
  showBulletContextMenu(x: number, y: number): void;
  showTableContextMenu(table: HTMLTableElement, cell: HTMLTableCellElement, x: number, y: number): void;
  /** Selección por caja: estado compartido con el resto del editor. */
  resetPointerSelection(): void;
  setSuppressNextBulletClick(value: boolean): void;
  consumeSuppressNextBulletClick(): boolean;
  pasteBulletClipboard(targetBlockId: string, clipboardText: string, page: PageData): Promise<void>;
  pasteNativeClipboardImage(blockId: string, force: boolean, page: PageData): Promise<boolean>;
  insertClipboardImageFile(file: File, blockId: string, page: PageData): Promise<void>;
  insertClipboardImageSource(source: string, blockId: string, page: PageData): Promise<void>;
  clipboardImageFile(clipboard: DataTransfer | null): File | null;
  clipboardHtmlImageSource(clipboard: DataTransfer | null): string | null;
  supportedImageExtension(file: File): string | null;
  markClipboardImagePaste(): void;
  markClipboardTextPaste(): void;
  handleEditorKeyDown(event: KeyboardEvent, blockId: string, page: PageData, editor: HTMLElement): void;
  ensureBlockCreatedAt(node: BlockNode): void;
  loadPage(title: string): void | Promise<void>;
  renderSidebar(): void;
  executeQuery(queryText: string, limit: number): QueryResult[];
  imageBlock(source: string, alt: string, blockId: string): HTMLImageElement;
  getStandaloneMarkdownImage(content: string): { source: string; alt: string; text: string } | null;
  imageBlockContent(image: { source: string; text: string }): string;
  syncBlockTableAlignment(editor: HTMLElement, row: HTMLElement): void;
}

let host: BlockRenderHost | null = null;

/** Tope incremental por bloque `{{query}}`; se reinicia si cambia la consulta. */
const QUERY_RESULT_PAGE_SIZE = 10;
const queryResultLimits = new Map<string, { text: string; limit: number }>();

export function configureBlockRender(next: BlockRenderHost): void {
  host = next;
}

function getHost(): BlockRenderHost {
  if (!host) throw new Error("block-render: falta configureBlockRender()");
  return host;
}
export function renderBlockNode(node: BlockNode, parent: HTMLElement, page: PageData = getHost().getCurrentPage()) {
  const item = document.createElement("div");
  item.className = `block-item${getBulletSelection().includes(node.id) ? " is-selected" : ""}`;
  item.dataset.id = node.id;
  item.dataset.pageId = page.id;

  const hasChildren = node.children && node.children.length > 0;

  const row = document.createElement("div");
  row.className = `block-row${getBulletSelection().includes(node.id) ? " is-selected" : ""}`;

  // Handle (Chevron + Bullet)
  const handle = document.createElement("div");
  handle.className = "block-bullet-handle";
  // Superficie de arrastre amplia: mantener clic izquierdo sobre el tirador
  // mueve el bullet (o todos los seleccionados), como en otros outliners.
  handle.draggable = true;
  handle.title = "Mantén pulsado y arrastra para mover; suelta sobre otro bullet para anidar";

  const { text: contentWithoutProperties, properties } = splitBlockProperties(node.content);
  const callout = node.type === "image" ? null : parseCalloutProperties(properties);
  if (callout) {
    item.classList.add("is-callout");
    item.dataset.callout = callout.id;
    item.style.setProperty("--callout-color", callout.color);
  }
  if (properties.length > 0) {
    const propertyDetails = document.createElement("details");
    propertyDetails.className = "block-properties";
    propertyDetails.draggable = false;
    const summary = document.createElement("summary");
    summary.title = "Mostrar propiedades del bullet";
    summary.setAttribute("aria-label", "Mostrar propiedades del bullet");
    const propertyList = document.createElement("div");
    propertyList.className = "block-properties-list";
    properties.forEach((property) => {
      const propertyItem = document.createElement("div");
      propertyItem.innerText = property;
      propertyList.appendChild(propertyItem);
    });
    propertyDetails.append(summary, propertyList);
    handle.appendChild(propertyDetails);
  }

  const toggle = document.createElement("span");
  toggle.className = `collapse-toggle ${hasChildren ? "" : "is-hidden"} ${node.collapsed ? "is-collapsed" : ""
    }`;
  toggle.innerHTML = "▼";
  toggle.draggable = false;
  toggle.addEventListener("click", (e) => {
    e.stopPropagation();
    page.blocks = toggleCollapse(page.blocks, node.id);
    getHost().savePage(page);
    getHost().renderBlocks();
  });
  handle.appendChild(toggle);

  const bullet = document.createElement("div");
  bullet.className = `bullet-dot ${hasChildren && node.collapsed ? "has-collapsed-children" : ""}`;
  bullet.draggable = false;
  bullet.title = "Arrastra para mover; suelta sobre otro bullet para anidar";
  bullet.addEventListener("click", (event: MouseEvent) => {
    if (getHost().consumeSuppressNextBulletClick()) {
      return;
    }
    if (event.shiftKey) {
      selectBulletRange(getBulletSelectionAnchorId() || node.id, node.id, false, page);
    } else if (event.ctrlKey || event.metaKey) {
      toggleBulletSelection(node.id, page);
    } else {
      clearBulletSelection();
      setBulletSelectionAnchorId(node.id);
    }
    const editor = item.querySelector<HTMLElement>(".block-editor");
    editor?.focus();
  });
  bullet.addEventListener("contextmenu", (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!getBulletSelection().includes(node.id)) {
      selectBulletRange(node.id, node.id, false, page);
    }
    getHost().setContextBlock(node.id, page);
    getHost().setContextImageSource(null);
    getHost().setContextSelectionRange({ start: 0, end: 0 });
    getHost().showBulletContextMenu(event.clientX, event.clientY);
  });
  handle.addEventListener("dragstart", (event: DragEvent) => {
    if (!event.dataTransfer) return;
    // Si el bullet ya está en una selección múltiple se arrastra el grupo;
    // si no, se selecciona él solo antes de empezar el arrastre.
    const sourceIds = getBulletSelection().includes(node.id)
      ? getSelectedBlockRoots(page.blocks, new Set(getBulletSelection())).map((root) => root.id)
      : [node.id];
    if (!getBulletSelection().includes(node.id)) {
      clearBulletSelection();
      setBulletSelection([node.id]);
      setBulletSelectionAnchorId(node.id);
      refreshBulletSelection();
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-sinnotas-block-list", JSON.stringify(sourceIds));
    event.dataTransfer.setData("application/x-sinnotas-block", sourceIds[0]);
    event.dataTransfer.setData("text/plain", sourceIds[0]);
    // Un gesto iniciado en el handle no debe seguir vivo como selección por caja.
    getHost().resetPointerSelection();
    document.body.classList.remove("is-bullet-selecting");
    getHost().setSuppressNextBulletClick(true);
    const root = item.closest<HTMLElement>(".blocks-tree") ?? getHost().getBlocksContainer();
    root.querySelectorAll<HTMLElement>(".block-item.is-dragging").forEach((element) => {
      element.classList.remove("is-dragging");
    });
    sourceIds.forEach((id) => {
      root.querySelector<HTMLElement>(`.block-item[data-id="${id}"]`)?.classList.add("is-dragging");
    });
  });
  bullet.addEventListener("dragend", () => {
    const root = item.closest<HTMLElement>(".blocks-tree") ?? getHost().getBlocksContainer();
    root.querySelectorAll(".block-item.is-dragging, .block-row.drop-target-before, .block-row.drop-target-after, .block-row.drop-target-inside")
      .forEach((element) => element.classList.remove(
        "is-dragging",
        "drop-target-before",
        "drop-target-after",
        "drop-target-inside"
      ));
  });
  item.addEventListener("dragover", (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes("application/x-sinnotas-block")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const rowElement = item.querySelector<HTMLElement>(":scope > .block-row");
    if (!rowElement) return;
    rowElement.classList.remove("drop-target-before", "drop-target-after", "drop-target-inside");
    const targetIsBullet = event.target instanceof Element && !!event.target.closest(".bullet-dot");
    const bounds = rowElement.getBoundingClientRect();
    const relativeY = (event.clientY - bounds.top) / Math.max(bounds.height, 1);
    const position = targetIsBullet || (relativeY >= 0.3 && relativeY <= 0.7)
      ? "inside"
      : relativeY < 0.3 ? "before" : "after";
    rowElement.classList.add(`drop-target-${position}`);
  });
  item.addEventListener("dragleave", (event: DragEvent) => {
    if (event.relatedTarget instanceof Node && item.contains(event.relatedTarget)) return;
    item.querySelector<HTMLElement>(":scope > .block-row")?.classList.remove(
      "drop-target-before",
      "drop-target-after",
      "drop-target-inside"
    );
  });
  item.addEventListener("drop", (event: DragEvent) => {
    const rawList = event.dataTransfer?.getData("application/x-sinnotas-block-list");
    const singleId = event.dataTransfer?.getData("application/x-sinnotas-block");
    let sourceIds: string[] = [];
    if (rawList) {
      try {
        const parsed: unknown = JSON.parse(rawList);
        if (Array.isArray(parsed)) sourceIds = parsed.filter((id): id is string => typeof id === "string");
      } catch {
        sourceIds = [];
      }
    }
    if (sourceIds.length === 0 && singleId) sourceIds = [singleId];
    if (sourceIds.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rowElement = item.querySelector<HTMLElement>(":scope > .block-row");
    if (!rowElement) return;
    const classes = rowElement.classList;
    const position = classes.contains("drop-target-inside")
      ? "inside"
      : classes.contains("drop-target-before") ? "before" : "after";
    const newTree = moveBlocksTo(page.blocks, new Set(sourceIds), node.id, position);
    if (!newTree) return;
    const previousTree = page.blocks;
    page.blocks = newTree;
    getHost().setCursorState({ blockId: sourceIds[0], offset: 0 });
    void (async () => {
      try {
        await getHost().savePage(page);
        getHost().renderBlocks();
        setBulletSelection(sourceIds.filter((id) => findNodeLocation(page.blocks, id) !== null));
        setBulletSelectionAnchorId(sourceIds[0]);
        refreshBulletSelection();
      } catch (error) {
        console.error("No se pudo guardar el nuevo orden de los bullets:", error);
        page.blocks = previousTree;
        getHost().setCursorState(null);
        getHost().renderBlocks();
        showToast("No se pudo guardar el nuevo orden de los bullets.");
      }
    })();
  });
  handle.appendChild(bullet);
  row.appendChild(handle);

  if (node.type === "image") {
    row.classList.add("has-image");
    const visible = splitBlockProperties(node.content).text;
    const visibleLines = visible.split(/\r?\n/);
    let source = (visibleLines[0] || "").trim();
    let alt = node.imageAlt || "Imagen";
    let text = visibleLines.slice(1).join("\n").trim();

    // Vista previa: imagen y, solo si hay texto, una línea debajo. Sin texto
    // no se reserva ningún hueco.
    const preview = document.createElement("div");
    preview.className = "block-image-preview";
    const imageLine = document.createElement("div");
    imageLine.className = "block-image-line";
    imageLine.appendChild(handle);
    const createBlockImage = (imgSource: string, imgAlt: string): HTMLImageElement => {
      const element = getHost().imageBlock(imgSource, imgAlt, node.id);
      element.classList.add("block-image-node");
      element.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        getHost().setContextBlock(node.id, page);
        getHost().setContextImageSource(imgSource);
        getHost().setContextSelectionRange({ start: 0, end: 0 });
        getHost().showBlockContextMenu(event.clientX, event.clientY);
      });
      return element;
    };
    let image = createBlockImage(source, alt);
    imageLine.appendChild(image);
    preview.appendChild(imageLine);
    const previewText = document.createElement("div");
    previewText.className = "block-image-preview-text";
    previewText.hidden = !text;
    getHost().renderMarkdownText(previewText, text);
    preview.appendChild(previewText);

    // Un único editor, como en apps similares: al editar el bloque se ve todo
    // su Markdown (ruta incluida); al salir vuelve la vista previa.
    const editor = document.createElement("div");
    editor.className = "block-editor block-image-editor";
    editor.contentEditable = "true";
    editor.spellcheck = false;
    editor.dataset.id = node.id;
    editor.textContent = buildAttachmentMarkdown({ source, alt, text });

    // El tirador/bullet se comparte entre la vista previa y el editor: se
    // mueve al renglón que esté visible para que la viñeta no desaparezca
    // mientras se edita el Markdown del bloque.
    const editLine = document.createElement("div");
    editLine.className = "block-image-line block-image-edit-line";
    editLine.appendChild(editor);

    // PR #9404: guardar scrollTop, mutar, restaurar scrollTop en el
    // mismo tick. Fijar la altura del renglón es antiestético y no evita el
    // salto del contenedor; lo que importa es no perder la posición de scroll.
    const scrollRoot = row.closest<HTMLElement>(".content-scroll");
    const withPreservedScroll = (change: () => void): void => {
      const savedTop = scrollRoot?.scrollTop ?? 0;
      change();
      if (scrollRoot) scrollRoot.scrollTop = savedTop;
    };

    const startEditing = (): void => {
      withPreservedScroll(() => {
        editingImageBlocks.add(node.id);
        editLine.prepend(handle);
        preview.hidden = true;
        editor.hidden = false;
        editor.textContent = buildAttachmentMarkdown({ source, alt, text });
      });
      editor.focus({ preventScroll: true });
      setCaretOffset(editor, editor.textContent?.length ?? 0);
    };
    const stopEditing = (): void => {
      withPreservedScroll(() => {
        editingImageBlocks.delete(node.id);
        imageLine.prepend(handle);
        preview.hidden = false;
        editor.hidden = true;
      });
    };
    editor.hidden = !editingImageBlocks.has(node.id);
    preview.hidden = editingImageBlocks.has(node.id);
    if (editingImageBlocks.has(node.id)) editLine.prepend(handle);

    // El tirador tiene su propio pointerdown: listener directo y en captura.
    handle.addEventListener("click", (event) => {
      event.stopPropagation();
      startEditing();
    }, true);
    preview.addEventListener("click", (event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("img.block-image-node")) return; // clic = oclusiones
      startEditing();
    });

    editor.addEventListener("input", () => {
      const loc = findNodeLocation(page.blocks, node.id);
      if (!loc) return;
      const raw = (editor.innerText || editor.textContent || "").replace(/\r\n?/g, "\n");
      const parsed = parseImageAttachment(raw);
      if (!parsed) return;
      ({ source, alt, text } = parsed);
      const currentNode = loc.parentList[loc.index];
      currentNode.imageAlt = alt;
      setVisibleBlockContent(currentNode, `${source}${text ? `\n${text}` : ""}`);
      getHost().scheduleSavePage(page);
    });
    editor.addEventListener("keydown", (event: KeyboardEvent) => {
      getHost().handleEditorKeyDown(event, node.id, page, editor);
    });
    editor.addEventListener("blur", () => {
      void getHost().flushPendingSaves();
      const raw = (editor.innerText || editor.textContent || "").replace(/\r\n?/g, "\n");
      const edited = resolveEditedAttachment(raw);
      const loc = findNodeLocation(page.blocks, node.id);
      if (!loc) return;
      const currentNode = loc.parentList[loc.index];
      if (edited.kind === "image") {
        ({ source, alt, text } = edited.attachment);
        currentNode.imageAlt = alt;
        setVisibleBlockContent(currentNode, `${source}${text ? `\n${text}` : ""}`);
        // Tauri no repinta un <img> cuyo src falló antes. Sustituir solo ese
        // elemento fuerza una carga nueva sin reconstruir el árbol (que
        // reiniciaba el scroll) ni comerse el clic sobre otro bullet.
        const fresh = createBlockImage(source, alt);
        image.replaceWith(fresh);
        image = fresh;
        getHost().renderMarkdownText(previewText, text);
        previewText.hidden = !text;
        stopEditing();
        getHost().scheduleSavePage(page);
      } else {
        currentNode.type = "text";
        delete currentNode.imageAlt;
        setVisibleBlockContent(currentNode, edited.text);
        stopEditing();
        void getHost().savePage(page).then(() => getHost().renderBlocks());
      }
    });
    row.append(preview, editLine);
  } else {
    const editorWrap = document.createElement("div");
    editorWrap.className = "block-editor-wrap";

    const isTodo = /^(TODO|LATER)\s+/i.test(node.content);
    const isDoing = /^(DOING|NOW)\s+/i.test(node.content);
    const isDone = /^DONE\s+/i.test(node.content);

    if (isTodo || isDoing || isDone) {
      const taskPill = document.createElement("span");
      taskPill.className = `task-pill ${isTodo ? "todo" : isDoing ? "doing" : "done"}`;
      taskPill.innerText = isTodo ? "TODO" : isDoing ? "DOING" : "DONE";
      taskPill.addEventListener("click", () => {
        node.content = toggleTaskStatus(node.content);
        void getHost().savePage(page);
        getHost().renderBlocks();
      });
      editorWrap.appendChild(taskPill);
    }

    const editor = document.createElement("div");
    editor.className = `block-editor ${isDone ? "block-content-done" : ""}`;
    editor.contentEditable = "true";
    editor.spellcheck = false;
    editor.dataset.id = node.id;
    editor.dataset.placeholder = "Escribe algo...";
    const headingLevel = properties.find((property) => /^heading::\s*h?[1-6]\b/i.test(property))
      ?.match(/^heading::\s*h?([1-6])\b/i)?.[1];
    if (headingLevel) {
      editor.dataset.heading = headingLevel;
    }
    const textColor = properties.find((property) => /^color::\s*#[\da-f]{6}\b/i.test(property))
      ?.match(/^color::\s*(#[\da-f]{6})\b/i)?.[1];
    const backgroundColor = properties.find((property) => /^background-color::\s*#[\da-f]{6}\b/i.test(property))
      ?.match(/^background-color::\s*(#[\da-f]{6})\b/i)?.[1];
    if (textColor) editor.style.color = textColor;
    if (backgroundColor) {
      editor.style.backgroundColor = `${backgroundColor}22`;
      editor.style.borderRadius = "6px";
      editor.style.paddingInline = "4px";
    }

    const rawContent = splitTaskPrefix(contentWithoutProperties).text;
    getHost().renderMarkdownText(editor, rawContent);
    getHost().syncBlockTableAlignment(editor, row);

    editor.addEventListener("input", () => {
      const loc = findNodeLocation(page.blocks, node.id);
      if (!loc) return;
      const currentNode = loc.parentList[loc.index];
      const content = serializeEditorContent(editor);
      const standaloneImage = getHost().getStandaloneMarkdownImage(content);
      if (standaloneImage) {
        const previousContent = currentNode.content;
        const previousType = currentNode.type;
        const previousAlt = currentNode.imageAlt;
        currentNode.type = "image";
        currentNode.imageAlt = standaloneImage.alt;
        setVisibleBlockContent(currentNode, getHost().imageBlockContent(standaloneImage));
        getHost().setCursorState(null);
        void getHost().savePage(page).then(() => getHost().renderBlocks()).catch((error: unknown) => {
          console.error("No se pudo convertir el bullet en imagen:", error);
          currentNode.content = previousContent;
          currentNode.type = previousType;
          if (previousAlt === undefined) delete currentNode.imageAlt;
          else currentNode.imageAlt = previousAlt;
          getHost().setCursorState({ blockId: node.id, offset: content.length });
          void getHost().savePage(page).catch((rollbackError: unknown) => {
            console.error("No se pudo restaurar el bullet de texto:", rollbackError);
          });
          getHost().renderBlocks();
          showToast("No se pudo guardar el bloque de imagen.");
        });
        return;
      }

      currentNode.type = "text";
      delete currentNode.imageAlt;
      const caretOffset = getCaretOffset(editor);
      const wasFlashcard = isFlashcardBlockContent(currentNode.content);
      setVisibleBlockContent(currentNode, content);
      if (!wasFlashcard && isFlashcardBlockContent(currentNode.content)) {
        getHost().ensureBlockCreatedAt(currentNode);
      }
      if (
        content !== getVisibleBlockContent(currentNode.content) ||
        !getHost().wikilinksMatchEditor(editor, content)
      ) {
        getHost().renderMarkdownText(editor, getVisibleBlockContent(currentNode.content), true);
        getHost().syncBlockTableAlignment(editor, row);
        setCaretOffset(editor, caretOffset);
      }
      getHost().scheduleSavePage(page);
      updateWikilinkAutocomplete(editor, node.id);
      updateQueryAutocomplete(editor, node.id);
      updateSlashMenu(editor, node.id);
    });

    editor.addEventListener("focus", () => {
      const content = serializeEditorContent(editor);
      const offset = getRenderedCaretOffset(editor);
      getHost().renderMarkdownText(editor, content, true);
      getHost().syncBlockTableAlignment(editor, row);
      setCaretOffset(editor, offset);
      updateSlashMenu(editor, node.id);
    });
    editor.addEventListener("blur", () => {
      void getHost().flushPendingSaves();
      const content = serializeEditorContent(editor);
      // En WebViews `document.activeElement` durante blur no es fiable: el
      // estado de edición se pasa explícitamente para que el bloque vuelva a
      // renderizarse siempre (wikilinks inclusive).
      getHost().renderMarkdownText(editor, content, false);
      getHost().syncBlockTableAlignment(editor, row);
      hideWikilinkAutocompleteForEditor(editor);
      handleQueryAutocompleteEditorBlur(editor);
      hideSlashMenuFor(editor);
    });

    editor.addEventListener("mouseup", (event: MouseEvent) => {
      const selection = getHost().readEditorSelection(editor, node.id);
      if (!selection && event.button === 0 && getHost().getLastEditorSelection()?.blockId === node.id) {
        getHost().setLastEditorSelection(null);
      }
    });
    editor.addEventListener("keyup", (event) => {
      const selection = getHost().readEditorSelection(editor, node.id);
      if (!selection && getHost().getLastEditorSelection()?.blockId === node.id) getHost().setLastEditorSelection(null);
      if (event.key === "Escape") return;
      if (
        (event.key === "ArrowDown" || event.key === "ArrowUp") &&
        (isWikilinkAutocompleteOpen() || isQueryAutocompleteOpen())
      ) {
        return;
      }
      updateWikilinkAutocomplete(editor, node.id);
      updateQueryAutocomplete(editor, node.id);
    });

    editor.addEventListener("click", (event) => {
      const target = event.target instanceof Element
        ? event.target.closest<HTMLElement>(".wikilink-anchor[data-wikilink-title]")
        : null;
      const title = target?.dataset.wikilinkTitle;
      if (title) {
        event.preventDefault();
        event.stopPropagation();
        hideWikilinkAutocomplete();
        getHost().loadPage(title);
        return;
      }
      if (event.shiftKey) {
        selectBulletRange(getBulletSelectionAnchorId() || node.id, node.id, false, page);
      } else if (event.ctrlKey || event.metaKey) {
        toggleBulletSelection(node.id, page);
      } else {
        clearBulletSelection();
        setBulletSelectionAnchorId(node.id);
      }
    });

    editor.addEventListener("contextmenu", (event) => {
      const target = event.target instanceof HTMLElement
        ? event.target.closest<HTMLTableCellElement>(".table-cell")
        : null;
      if (target) {
        event.preventDefault();
        event.stopPropagation();
        const table = target.closest<HTMLTableElement>(".markdown-block-table");
        if (table) {
          getHost().setContextBlock(node.id, page);
          // Los offsets del menú se calculan dentro de la celda, no del bloque,
          // para que el formato no se aplique a toda la tabla.
          getHost().setContextSelection(target, node.id);
          getHost().showTableContextMenu(table, target, event.clientX, event.clientY);
        }
      }
    });

    installTableInteraction(editor);

    editor.addEventListener("keydown", (event: KeyboardEvent) => {
      getHost().handleEditorKeyDown(event, node.id, page, editor);
    });
    editor.addEventListener("paste", (event: ClipboardEvent) => {
      const file = getHost().clipboardImageFile(event.clipboardData);
      const imageSource = file ? null : getHost().clipboardHtmlImageSource(event.clipboardData);
      if (file || imageSource) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (file) {
          if (getHost().supportedImageExtension(file)) getHost().markClipboardImagePaste();
          void getHost().insertClipboardImageFile(file, node.id, page);
          return;
        }
        if (imageSource) {
          getHost().markClipboardImagePaste();
          void getHost().insertClipboardImageSource(imageSource, node.id, page);
        }
        return;
      }

      const text = event.clipboardData?.getData("text/plain");
      if (text) {
        getHost().markClipboardTextPaste();
        return;
      }
      if (isTauri()) void getHost().pasteNativeClipboardImage(node.id, false, page);
    });
    editor.addEventListener("paste", (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData("text/plain");
      if (!text || (!getBulletSelection().length && !/^\s*(?:[-*+]|\d+\.)\s+/m.test(text))) return;
      // Para listas de bullets de origen rico: el HTML se convierte con lista
      // blanca a Markdown antes de la reconstrucción jerárquica, así el
      // pegado respeta la indentación y el formato inline permitido.
      const html = event.clipboardData?.getData("text/html") || "";
      const richBulletText = html ? sanitizePastedHtmlToMarkdown(html) : "";
      // Preferir la versión whitelisted del HTML cuando conserva la lista; así
      // el pegado rico respeta la indentación y el formato inline permitido.
      const textList = richBulletText && /^\s*(?:[-*+]|\d+\.)\s+/m.test(richBulletText)
        ? richBulletText
        : /^\s*(?:[-*+]|\d+\.)\s+/m.test(text || "") ? text : "";
      if (!textList) return;
      event.preventDefault();
      // El pegado rich de bullets ya se resuelve aquí con la jerarquía; se
      // corta la burbuja para que el pegado textual seguro del document no
      // duplique el contenido.
      event.stopImmediatePropagation();
      void getHost().pasteBulletClipboard(node.id, textList, page);
    });

    editor.addEventListener("contextmenu", (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();

      getHost().setContextBlock(node.id, page);
      getHost().setContextImageSource(null);
      getHost().setContextSelection(editor, node.id);
      getHost().showBlockContextMenu(event.clientX, event.clientY);
    });

    editorWrap.appendChild(editor);
    row.appendChild(editorWrap);
  }
  if (callout) {
    const header = document.createElement("div");
    header.className = "callout-header";
    const icon = document.createElement("span");
    icon.className = "callout-header-icon";
    icon.appendChild(createCalloutIcon(callout.icon, 17));
    const title = document.createElement("span");
    title.className = "callout-header-title";
    title.textContent = callout.title;
    header.append(icon, title);
    item.appendChild(header);
  }
  item.appendChild(row);

  if (hasChildren) {
    const childrenContainer = document.createElement("div");
    childrenContainer.className = `block-children ${node.collapsed ? "is-hidden" : ""}`;
    for (const child of node.children) {
      renderBlockNode(child, childrenContainer, page);
    }
    item.appendChild(childrenContainer);
  }

  parent.appendChild(item);
}

/** Bloques imagen que deben abrirse en modo edición tras un re-render. */
const editingImageBlocks = new Set<string>();

function createEditorTableCell(
  cell: HTMLTableCellElement,
  text: string,
  colIndex: number,
  alignment: MarkdownTableModel["alignments"][number]
): void {
  cell.className = "table-cell";
  cell.contentEditable = "true";
  cell.dataset.colIndex = String(colIndex);
  const rememberCell = () => selectTableCell(cell);
  cell.addEventListener("mousedown", rememberCell);
  cell.addEventListener("focus", rememberCell);
  if (alignment) {
    cell.dataset.align = alignment;
    cell.classList.add(`markdown-align-${alignment}`);
  }
  const inlineContent = document.createElement("div");
  renderMarkdownText(inlineContent, text);
  cell.append(...Array.from(inlineContent.childNodes));
}

function buildEditorTable(table: MarkdownTableModel, tableIndex: number): HTMLTableElement {
  const element = document.createElement("table");
  element.className = "markdown-block-table";
  element.dataset.tableIndex = String(tableIndex);

  const thead = element.createTHead();
  const headerRow = document.createElement("tr");
  headerRow.className = "table-row";
  headerRow.dataset.rowIndex = "0";
  headerRow.draggable = true;
  table.header.forEach((text, colIndex) => {
    const cell = document.createElement("th");
    createEditorTableCell(cell, text, colIndex, table.alignments[colIndex] ?? null);
    headerRow.appendChild(cell);
  });
  thead.appendChild(headerRow);

  const tbody = element.createTBody();
  table.rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    tr.className = "table-row";
    tr.dataset.rowIndex = String(rowIndex + 1);
    tr.draggable = true;
    row.forEach((text, colIndex) => {
      const cell = document.createElement("td");
      createEditorTableCell(cell, text, colIndex, table.alignments[colIndex] ?? null);
      tr.appendChild(cell);
    });
    tbody.appendChild(tr);
  });
  return element;
}

const tableToolbarHost = {
  onAction: (action: TableEditAction, table: HTMLTableElement): void => {
    applyTableEditToBlockTable(table, action);
  },
};

export function renderMarkdownText(
  editor: HTMLElement,
  content: string,
  isEditing = document.activeElement === editor
): void {
  const tableRanges = findMarkdownTableRanges(content);
  if (tableRanges.length > 0) {
    const fragment = document.createDocumentFragment();
    const appendRichSegment = (segment: string) => {
      if (!segment) return;
      const container = document.createElement("span");
      renderMarkdownText(container, segment);
      fragment.append(...Array.from(container.childNodes));
    };
    let currentPos = 0;
    tableRanges.forEach((range, tableIndex) => {
      appendRichSegment(content.slice(currentPos, range.index));
      const table = buildEditorTable(range.model, tableIndex);
      const wrapper = document.createElement("div");
      wrapper.className = "markdown-table-wrapper";
      wrapper.append(createTableToolbar(table, tableToolbarHost), table);
      fragment.appendChild(wrapper);
      currentPos = range.index + range.length;
    });
    appendRichSegment(content.slice(currentPos));
    editor.replaceChildren(fragment);
    return;
  }

  const queryPattern = /\{\{query\s*([^\}]*)\}\}/;
  const queryMatch = content.match(queryPattern);
  if (queryMatch && !isEditing) {
    const queryIndex = queryMatch.index ?? 0;
    const queryText = queryMatch[1].trim();
    const beforeQuery = content.slice(0, queryIndex);
    const afterQuery = content.slice(queryIndex + queryMatch[0].length);

    const fragment = document.createDocumentFragment();
    if (beforeQuery) {
      const beforeContainer = document.createElement("span");
      renderMarkdownText(beforeContainer, beforeQuery);
      fragment.append(...Array.from(beforeContainer.childNodes));
    }

    const queryContainer = document.createElement("div");
    queryContainer.className = "query-result-container";
    queryContainer.dataset.query = queryText;

    const queryLabel = document.createElement("div");
    queryLabel.className = "query-label";
    queryLabel.title = queryText;
    queryContainer.appendChild(queryLabel);

    const resultsList = document.createElement("div");
    resultsList.className = "query-results";

    const queryBlockId = editor.dataset.id ?? "";
    const storedLimit = queryResultLimits.get(queryBlockId);
    const limit = storedLimit && storedLimit.text === queryText
      ? storedLimit.limit
      : QUERY_RESULT_PAGE_SIZE;
    const results = getHost().executeQuery(queryText, limit);
    // Cabecera legible: resumen humano de la sintaxis + contador acotado.
    if (queryText) {
      const description = describeQuery(queryText);
      const summaryParts =
        description.kind === "property"
          ? [
              translate("Propiedad"),
              description.key,
              description.value ? `= ${description.value}` : "",
            ]
          : description.kind === "link"
            ? [translate("Enlace"), description.text]
            : description.kind === "tag"
              ? [translate("Etiqueta"), `#${description.text}`]
              : description.kind === "title"
                ? [translate("Título"), `«${description.text}»`]
                : [];
      const summary = document.createElement("span");
      summary.className = "query-summary";
      summary.textContent = summaryParts.filter(Boolean).join(" ");
      const count = document.createElement("span");
      count.className = "query-count";
      count.textContent = `${results.length}${results.length >= limit ? "+" : ""}`;
      count.title = translate("Resultados");
      count.setAttribute("aria-label", `${translate("Resultados")}: ${count.textContent}`);
      queryLabel.append(summary, count);
    } else {
      queryLabel.remove();
    }
    if (results.length === 0) {
      if (!queryText) {
        const hint = document.createElement("div");
        hint.className = "query-hint";
        hint.textContent = translate("Escribe un título, o elige qué buscar:");
        const starters = document.createElement("div");
        starters.className = "query-starters";
        const addStarter = (label: string, token: string): void => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "query-starter";
          button.textContent = label;
          button.addEventListener("pointerdown", (event) => event.preventDefault());
          button.addEventListener("click", (event) => {
            event.preventDefault();
            openQueryStarter(queryBlockId, token);
          });
          starters.appendChild(button);
        };
        addStarter(translate("Título"), "");
        addStarter(translate("Propiedad"), "prop:");
        addStarter(translate("Enlace"), "link:");
        resultsList.append(hint, starters);
      } else {
        const noResults = document.createElement("div");
        noResults.className = "query-no-results";
        noResults.textContent = translate("No se encontraron resultados");
        resultsList.appendChild(noResults);
      }
    } else {
      results.forEach(result => {
        const resultItem = document.createElement("div");
        resultItem.className = "query-result-item";
        const head = document.createElement("div");
        head.className = "query-result-head";
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("aria-hidden", "true");
        icon.classList.add("query-result-icon");
        const outline = document.createElementNS("http://www.w3.org/2000/svg", "path");
        outline.setAttribute("d", "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z");
        const fold = document.createElementNS("http://www.w3.org/2000/svg", "path");
        fold.setAttribute("d", "M14 3v5h5");
        icon.append(outline, fold);
        const link = document.createElement("a");
        link.className = "query-result-link";
        link.href = "#";
        link.dataset.wikilinkTitle = result.title;
        link.textContent = result.title;
        link.addEventListener("pointerdown", (event) => event.preventDefault());
        link.addEventListener("click", (e) => {
          e.preventDefault();
          const page = getHost().getPages().find(p => p.title === result.title);
          if (page) {
            getHost().setCurrentPage(page);
            getHost().renderBlocks();
            getHost().renderSidebar();
          }
        });
        head.append(icon, link);
        resultItem.appendChild(head);
        if (result.snippet) {
          const snippet = document.createElement("div");
          snippet.className = "query-result-snippet";
          snippet.textContent = result.snippet;
          resultItem.appendChild(snippet);
        }
        resultsList.appendChild(resultItem);
      });
      // Incremental: si la ventana está llena puede haber más resultados.
      if (results.length >= limit) {
        const more = document.createElement("button");
        more.type = "button";
        more.className = "query-show-more";
        more.textContent = translate("Mostrar más");
        more.addEventListener("pointerdown", (event) => event.preventDefault());
        more.addEventListener("click", (event) => {
          event.preventDefault();
          queryResultLimits.set(queryBlockId, {
            text: queryText,
            limit: limit + QUERY_RESULT_PAGE_SIZE,
          });
          getHost().renderBlocks();
        });
        resultsList.appendChild(more);
      }
    }

    queryContainer.appendChild(resultsList);
    fragment.appendChild(queryContainer);

    if (afterQuery) {
      const afterContainer = document.createElement("span");
      renderMarkdownText(afterContainer, afterQuery);
      fragment.append(...Array.from(afterContainer.childNodes));
    }

    editor.replaceChildren(fragment);
    return;
  }

  const fragment = document.createDocumentFragment();
  if (!isEditing) {
    // Bloques cercados y matemáticas en bloque: se renderizan como nodos
    // atómicos que conservan su fuente original para serializar sin pérdidas.
    const blockPattern = /(```+|~~~+)([^\n]*)\n([\s\S]*?)\n\1|(?<!\$)\$\$([\s\S]+?)\$\$(?!\$)/g;
    // El código en línea (`...`) es literal: un $$ dentro no abre bloque.
    const inlineCodeRanges: Array<[number, number]> = [];
    for (let cursor = 0; cursor < content.length; cursor += 1) {
      if (content[cursor] !== "`") continue;
      const close = content.indexOf("`", cursor + 1);
      if (close < 0) break;
      inlineCodeRanges.push([cursor, close + 1]);
      cursor = close;
    }
    const insideInlineCode = (index: number): boolean =>
      inlineCodeRanges.some(([start, end]) => index >= start && index < end);
    let lastBlockIndex = 0;
    let blockMatch: RegExpExecArray | null;
    while ((blockMatch = blockPattern.exec(content)) !== null) {
      // Solo se descarta la alternativa de matemáticas, no los bloques cercados.
      if (blockMatch[4] !== undefined && insideInlineCode(blockMatch.index)) continue;
      if (blockMatch.index > lastBlockIndex) {
        appendInlineMarkdown(fragment, content.slice(lastBlockIndex, blockMatch.index), false);
      }
      if (blockMatch[1] !== undefined && blockMatch[3] !== undefined) {
        const pre = document.createElement("pre");
        pre.className = "code-block";
        pre.contentEditable = "false";
        pre.dataset.codeSource = blockMatch[3];
        const language = (blockMatch[2] || "").trim();
        if (language) pre.dataset.codeLanguage = language;
        const codeEl = document.createElement("code");
        codeEl.textContent = blockMatch[3];
        pre.appendChild(codeEl);
        fragment.appendChild(pre);
      } else if (blockMatch[4] !== undefined) {
        const source = blockMatch[4].trim();
        const display = document.createElement("div");
        display.className = "math-display";
        display.contentEditable = "false";
        display.dataset.mathSource = source;
        display.dataset.mathDisplay = "true";
        display.innerHTML = renderMathToHtml(source, true);
        fragment.appendChild(display);
      }
      lastBlockIndex = blockPattern.lastIndex;
    }
    if (lastBlockIndex < content.length) {
      appendInlineMarkdown(fragment, content.slice(lastBlockIndex), false);
    }
  } else {
    // Mientras se edita se muestra el Markdown crudo: así el cursor y el
    // portapapeles trabajan sobre texto plano y no sobre nodos de KaTeX.
    appendInlineMarkdown(fragment, content, true);
  }
  editor.replaceChildren(fragment);
}

function appendInlineMarkdown(
  fragment: DocumentFragment,
  content: string,
  isEditing: boolean
): void {
  const inlinePattern =
    /`([^`\r\n]+)`|\[\[([^\]\r\n]+)\]\]|\*\*([^*\r\n]+)\*\*|\*([^*\r\n]+)\*|_([^_\r\n]+)_|<u>([^<\r\n]+)<\/u>|==([^=\r\n]+)==|(?<![\\$])\$(?!\$)([^$\r\n]+?)\$(?!\$)|(?<![\p{L}\p{N}_])#([\p{L}\p{N}_/-]{1,100})/gu;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = inlinePattern.exec(content)) !== null) {
    if (match.index > lastIndex) {
      fragment.appendChild(document.createTextNode(content.slice(lastIndex, match.index)));
    }

    if (isEditing) {
      fragment.appendChild(document.createTextNode(match[0]));
      lastIndex = inlinePattern.lastIndex;
      continue;
    }

    const inlineCode = match[1];
    const title = match[2]?.trim();
    const bold = match[3];
    const italic = match[4];
    const italicAlt = match[5];
    const underline = match[6];
    const highlight = match[7];
    const inlineMathSource = match[8];
    const hashtag = match[9];

    if (inlineCode !== undefined) {
      const codeEl = document.createElement("code");
      codeEl.className = "code-inline";
      codeEl.contentEditable = "false";
      codeEl.dataset.codeSource = inlineCode;
      codeEl.textContent = inlineCode;
      fragment.appendChild(codeEl);
    } else if (title) {
      const link = document.createElement("a");
      link.className = "wikilink-anchor";
      link.dataset.wikilinkTitle = title;
      link.href = "#";
      link.textContent = title;
      link.contentEditable = "false";
      link.setAttribute("role", "link");
      link.addEventListener("pointerdown", (event) => event.preventDefault());
      fragment.appendChild(link);
    } else if (inlineMathSource !== undefined) {
      const span = document.createElement("span");
      span.className = "math-inline";
      span.contentEditable = "false";
      span.dataset.mathSource = inlineMathSource;
      span.innerHTML = renderMathToHtml(inlineMathSource, false);
      fragment.appendChild(span);
    } else if (hashtag !== undefined) {
      // Etiquetas como #card: se muestran como pill con el color de acento.
      // El textContent conserva el "#" para serializar el Markdown sin cambios.
      const tag = document.createElement("span");
      tag.className = "editor-tag";
      tag.textContent = `#${hashtag}`;
      fragment.appendChild(tag);
    } else {
      const tagName = bold !== undefined ? "strong"
        : italic !== undefined || italicAlt !== undefined ? "em"
          : underline !== undefined ? "u"
            : "mark";
      const value = bold || italic || italicAlt || underline || highlight || "";
      const formatted = document.createElement(tagName);
      formatted.textContent = value;
      fragment.appendChild(formatted);
    }
    lastIndex = inlinePattern.lastIndex;
  }
  if (lastIndex < content.length) {
    fragment.appendChild(document.createTextNode(content.slice(lastIndex)));
  }
}

