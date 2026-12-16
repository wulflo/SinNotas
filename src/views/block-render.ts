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
import { getVisibleBlockContent, splitTaskPrefix } from "./query-results";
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
  updateQueryAutocomplete,
} from "./query-autocomplete";
import { showToast } from "../ui/toast";

export interface BlockRenderHost {
  getCurrentPage(): PageData;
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
  imageBlock(source: string, alt: string, blockId: string): HTMLImageElement;
  getStandaloneMarkdownImage(content: string): { source: string; alt: string; text: string } | null;
  imageBlockContent(image: { source: string; text: string }): string;
  syncBlockTableAlignment(editor: HTMLElement, row: HTMLElement): void;
}

let host: BlockRenderHost | null = null;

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

