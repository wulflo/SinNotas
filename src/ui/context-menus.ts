/**
 * Menús contextuales del editor de bloques: menú de texto, menú del bullet y
 * menú de la nota en la sidebar. Incluye su apertura/cierre y las acciones de
 * los ítems `ctx-*` (formato, estructura, tarea, flashcard, oclusión,
 * copiar/pegar…).
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para el estado del
 * objetivo (bloque, página, selección, imagen), la bóveda, el repintado y las
 * operaciones de dominio que siguen viviendo en `desktop.ts`.
 */
import { translate } from "../i18n";
import type { BlockNode, PageData } from "../types";
import {
  applyFormatting,
  clearFormatting,
  findNodeLocation,
  getSelectedBlockRoots,
  indentBlocks,
  moveBlockDown,
  moveBlockUp,
  outdentBlocks,
  removeBlock,
  toggleTaskStatus,
} from "../editor/tree-engine";
import { setVisibleBlockContent } from "../editor/content-editable";
import {
  isFlashcardBlockContent,
  removeFlashcardMarkers,
  splitBlockProperties,
} from "../editor/flashcard-markers";
import { getVisibleBlockContent } from "../views/query-results";
import { formatTaskDueDate } from "../views/task-due";
import { openEquationEditor } from "../views/equation-editor";
import { findEquationAtCaret, insertEquationText } from "../editor/equation-text";
import { positionContextMenu } from "./context-menu";
import { closeAllContextSubmenus, initializeContextSubmenus } from "./context-submenu";
import { closeDisplayMenu, openDisplayMenu } from "./display-menu";

/** Funciones y estado de `desktop.ts` de los que dependen los menús. */
export interface ContextMenusHost {
  /** Bloque objetivo del último clic derecho. */
  getTargetBlockId(): string | null;
  /** Página del bloque objetivo (la nota abierta si no hay objetivo). */
  getContextPage(): PageData;
  /** Rango de selección dentro del bloque objetivo. */
  getSelectionRange(): { start: number; end: number };
  setSelectionRange(range: { start: number; end: number }): void;
  /** Fuente de imagen cuando el menú se abrió sobre una imagen. */
  getImageSource(): string | null;
  /** Ids de los bullets seleccionados en el editor. */
  getSelectedBulletIds(): string[];
  /** Texto seleccionado dentro del bloque objetivo, si lo hay. */
  getSelectedContextText(): string | null;
  /** Nota abierta ahora mismo. */
  getCurrentPage(): PageData;

  /** Limpia el estado del menú (objetivo y menú de tabla) al ocultarlo. */
  onMenusHidden(): void;
  /** Menú contextual de tablas, si ya se creó. */
  getTableContextMenu(): HTMLElement | null;

  savePage(page: PageData): void | Promise<void>;
  renderBlocks(): void;
  /** Registra el estado previo del árbol para deshacer. */
  captureHistory(page: PageData, previousTree: BlockNode[]): void;

  parseTaskDueDate(content: string): string | undefined;
  promptTaskDueDate(pageTitle: string, blockId: string, dueDate?: string): void | Promise<void>;
  applyHeading(blockId: string, level: number | null): void;
  applyBlockColor(blockId: string, color: string | null, mode: "text" | "background"): void;
  setBlockProperty(blockId: string, property: string, value: string | null, page: PageData): void;
  ensureBlockCreatedAt(node: BlockNode): void;
  deleteFlashcardsInSelection(): boolean;
  serializeBlockSubtree(block: BlockNode): string;
  copySelectedBullets(): void | Promise<void>;
  deleteSelectedBullets(page: PageData): Promise<void>;
  pasteBulletClipboard(blockId: string, payload: string, page: PageData): Promise<void>;
  pasteNativeClipboardImage(blockId: string, force: boolean, page: PageData): Promise<boolean>;
  /** Abre el selector de imagen y lo asocia al bloque. */
  openImagePicker(blockId: string): void;
  openImageOcclusionEditor(blockId: string, source: string): void;
  /** Editor de texto del bloque, si está montado en el DOM. */
  getBlockEditor(blockId: string): HTMLElement | null;
  /** Coloca el caret dentro de un editor ya enfocado. */
  setCaret(editor: HTMLElement, offset: number): void;
  /** Guarda la posición del cursor en el estado del editor. */
  setCursorState(blockId: string, offset: number): void;

  writeClipboardText(text: string): Promise<void>;
  readClipboardText(): Promise<string>;
  /** true en la aplicación Tauri. */
  isTauri(): boolean;
  /** Convierte HTML pegado a Markdown con lista blanca. */
  sanitizePastedHtmlToMarkdown(html: string): string;

  getPageById(pageId: string): PageData | undefined;
  /** Guarda el objetivo del menú de sidebar para sus acciones. */
  setSidebarContextPage(pageId: string, pageTitle: string): void;
  /** Abre el selector de plantillas para insertar en ese bloque. */
  openTemplatePicker(blockId: string): void;
  /** Abre el selector de callouts para insertar en ese bloque. */
  openCalloutPicker(blockId: string): void;

  showToast(message: string): void;
  runModalBoundary(modalName: string, fallback: () => void, render: () => void): void;
}

let host: ContextMenusHost | null = null;

function getHost(): ContextMenusHost {
  if (!host) throw new Error("context-menus: falta configureContextMenus()");
  return host;
}

let contextMenu: HTMLDivElement;
let bulletContextMenu: HTMLDivElement;
let sidebarContextMenu: HTMLDivElement;
let contextTextSelection: HTMLDivElement;
let contextImageOcclusion: HTMLDivElement;
let ctxIndentBtn: HTMLButtonElement | null;
let ctxOutdentBtn: HTMLButtonElement | null;

export function configureContextMenus(next: ContextMenusHost): void {
  host = next;
  contextMenu = document.getElementById("custom-context-menu") as HTMLDivElement;
  bulletContextMenu = document.getElementById("bullet-context-menu") as HTMLDivElement;
  sidebarContextMenu = document.getElementById("sidebar-context-menu") as HTMLDivElement;
  contextTextSelection = document.getElementById("context-text-selection") as HTMLDivElement;
  contextImageOcclusion = document.getElementById("ctx-image-occlusion") as HTMLDivElement;
  ctxIndentBtn = document.getElementById("ctx-indent") as HTMLButtonElement | null;
  ctxOutdentBtn = document.getElementById("ctx-outdent") as HTMLButtonElement | null;
  wireContextMenuShell();
  wireContextMenuActions();
}

/** Cierra los menús de texto/bullet/sidebar sin tocar el de tabla. */
export function closeTextAndBulletContextMenus(): void {
  closeDisplayMenu(contextMenu);
  closeDisplayMenu(bulletContextMenu);
  closeDisplayMenu(sidebarContextMenu);
}

export function showBlockContextMenu(x: number, y: number): void {
  const h = getHost();
  h.runModalBoundary("el menú contextual", hideAllContextMenus, () => {
    closeTextAndBulletContextMenus();
    const tableMenu = h.getTableContextMenu();
    if (tableMenu) closeDisplayMenu(tableMenu);
    contextMenu.classList.remove("submenus-left");
    closeAllContextSubmenus(contextMenu);
    const selectedText = h.getSelectedContextText();
    contextTextSelection.hidden = selectedText === null;
    // Con bullets seleccionados (pero sin selección de texto) ofrecer copiar el
    // subtree, igual que hace el menú del icono de bullet.
    const copyBullets = document.getElementById("ctx-copy-bullets");
    if (copyBullets) copyBullets.hidden = h.getSelectedBulletIds().length === 0 || selectedText !== null;
    const copyBulletsLabel = document.getElementById("ctx-copy-bullets-label");
    if (copyBulletsLabel) {
      copyBulletsLabel.textContent = translate("Copiar bullets");
    }
    contextImageOcclusion.hidden = h.getImageSource() === null;
    const title = contextMenu.querySelector<HTMLElement>(".context-menu-title");
    if (title) title.textContent = translate(h.getImageSource() === null ? "Texto" : "Imagen");
    openDisplayMenu(contextMenu, "flex");
    positionContextMenu(contextMenu, x, y);
  });
}

export function showBulletContextMenu(x: number, y: number): void {
  const h = getHost();
  h.runModalBoundary("el menú contextual", hideAllContextMenus, () => {
    closeDisplayMenu(contextMenu);
    closeDisplayMenu(sidebarContextMenu);
    const tableMenu = h.getTableContextMenu();
    if (tableMenu) closeDisplayMenu(tableMenu);
    bulletContextMenu.classList.remove("submenus-left");
    closeAllContextSubmenus(bulletContextMenu);
    contextTextSelection.hidden = true;
    contextImageOcclusion.hidden = true;
    h.setSelectionRange({ start: 0, end: 0 });
    const hasMultipleBullets = h.getSelectedBulletIds().length > 1;
    const copyLabel = document.getElementById("ctx-copy-label");
    const cutLabel = document.getElementById("ctx-cut-label");
    const deleteLabel = document.getElementById("ctx-delete-label");
    if (copyLabel) copyLabel.textContent = translate(hasMultipleBullets ? "Copiar bullets" : "Copiar bullet");
    if (cutLabel) cutLabel.textContent = translate(hasMultipleBullets ? "Cortar bullets seleccionados" : "Cortar bullet");
    if (deleteLabel) deleteLabel.textContent = translate(hasMultipleBullets ? "Borrar bullets seleccionados" : "Borrar bullet");
    const dueItem = document.getElementById("ctx-due-date");
    const dueValue = document.getElementById("ctx-due-date-value");
    if (dueItem) {
      const blockId = h.getTargetBlockId();
      const location = blockId ? findNodeLocation(h.getContextPage().blocks, blockId) : null;
      const content = location ? location.parentList[location.index].content : "";
      const dueDate = location ? h.parseTaskDueDate(content) : undefined;
      const isTask = /^(?:TODO|LATER|DOING|NOW|DONE)\s+/i.test(
        splitBlockProperties(content).text.trimStart()
      );
      dueItem.hidden = !isTask && !dueDate;
      if (dueValue) {
        dueValue.textContent = dueDate ? formatTaskDueDate(dueDate) : "";
        dueValue.hidden = !dueDate;
      }
    }
    openDisplayMenu(bulletContextMenu, "flex");
    positionContextMenu(bulletContextMenu, x, y);
  });
}

export function showSidebarContextMenu(x: number, y: number, pageId: string, pageTitle: string): void {
  const h = getHost();
  h.runModalBoundary("el menú contextual", hideAllContextMenus, () => {
    hideAllContextMenus();
    h.setSidebarContextPage(pageId, pageTitle);

    // Etiqueta dinámica de fijar/desfijar según el estado actual de la página.
    const page = h.getPageById(pageId);
    const pinLabel = document.getElementById("sctx-pin-label");
    if (pinLabel) {
      pinLabel.textContent = translate(page?.pinned ? "Desfijar nota" : "Fijar nota");
    }

    // Abrir con la app del sistema solo en la aplicación de escritorio. Se usa
    // display en vez de `hidden`: el CSS de .menu-item puede anularlo.
    const openSystemItem = document.getElementById("sctx-open-system");
    if (openSystemItem) openSystemItem.style.display = h.isTauri() ? "" : "none";

    openDisplayMenu(sidebarContextMenu, "flex");
    // Medir el menú ya visible para el anclaje; las constantes quedan como
    // respaldo si la medida no está disponible (display 0).
    const menuWidth = sidebarContextMenu.offsetWidth > 0 ? sidebarContextMenu.offsetWidth : 200;
    const menuHeight = sidebarContextMenu.offsetHeight > 0 ? sidebarContextMenu.offsetHeight : 186;
    const clampedX = Math.min(x, window.innerWidth - menuWidth - 10);
    const clampedY = Math.min(y, window.innerHeight - menuHeight - 10);

    sidebarContextMenu.style.left = `${clampedX}px`;
    sidebarContextMenu.style.top = `${clampedY}px`;
  });
}

export function hideAllContextMenus(): void {
  closeDisplayMenu(contextMenu);
  closeDisplayMenu(bulletContextMenu);
  closeDisplayMenu(sidebarContextMenu);
  const tableMenu = getHost().getTableContextMenu();
  if (tableMenu) closeDisplayMenu(tableMenu);
  closeAllContextSubmenus();
  contextMenu.classList.remove("submenus-left");
  bulletContextMenu.classList.remove("submenus-left");
  contextTextSelection.hidden = true;
  const copyBullets = document.getElementById("ctx-copy-bullets");
  if (copyBullets) copyBullets.hidden = true;
  contextImageOcclusion.hidden = true;
  getHost().onMenusHidden();
}

/** Abre el editor de ecuaciones en la posición del caret del bloque objetivo. */
export function openEquationEditorFromContext(): void {
  const h = getHost();
  const blockId = h.getTargetBlockId();
  if (!blockId) return;
  const page = h.getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;
  const visible = getVisibleBlockContent(location.parentList[location.index].content);
  const { start, end } = h.getSelectionRange();
  const caret = Math.min(Math.max(start, end), visible.length);
  // Si el cursor está dentro de una ecuación existente, se edita y se reemplaza.
  const existing = findEquationAtCaret(visible, caret);
  const rangeStart = existing ? existing.start : Math.min(start, end);
  const rangeEnd = existing ? existing.end : Math.max(start, end);
  hideAllContextMenus();
  openEquationEditor({
    initialLatex: existing?.latex,
    initialMode: existing?.mode,
    onInsert: (latex, mode) => {
      const current = findNodeLocation(page.blocks, blockId);
      if (!current) return;
      const node = current.parentList[current.index];
      const result = insertEquationText(
        getVisibleBlockContent(node.content),
        rangeStart,
        rangeEnd,
        latex,
        mode
      );
      setVisibleBlockContent(node, result.text);
      // `vault.onBeforeSave` registra el estado previo: un solo paso de undo.
      void h.savePage(page);
      h.renderBlocks();
      const editor = h.getBlockEditor(blockId);
      if (!editor) return;
      editor.focus({ preventScroll: true });
      h.setCaret(editor, result.caret);
      h.setCursorState(blockId, result.caret);
    },
  });
}

/** Cableado del ciclo de vida de los menús (clic fuera, cierre al elegir, submenús). */
function wireContextMenuShell(): void {
  const h = getHost();
  window.addEventListener("click", (e) => {
    const tableMenu = h.getTableContextMenu();
    if (
      !contextMenu.contains(e.target as Node) &&
      !bulletContextMenu.contains(e.target as Node) &&
      !sidebarContextMenu.contains(e.target as Node) &&
      !(tableMenu && tableMenu.contains(e.target as Node))
    ) {
      hideAllContextMenus();
    }
  });

  const closeMenuOnAction = (event: MouseEvent) => {
    if (
      event.target instanceof Element &&
      event.target.closest(".menu-item, .fmt-btn") &&
      !event.target.closest(".context-submenu-trigger")
    ) {
      hideAllContextMenus();
    }
  };
  contextMenu.addEventListener("click", closeMenuOnAction);
  bulletContextMenu.addEventListener("click", closeMenuOnAction);
  sidebarContextMenu.addEventListener("click", closeMenuOnAction);
  initializeContextSubmenus(contextMenu);
  initializeContextSubmenus(bulletContextMenu);
}

async function copyOrCutContextSelection(cut: boolean): Promise<void> {
  const h = getHost();
  const blockId = h.getTargetBlockId();
  const selectedText = h.getSelectedContextText();
  if (!blockId || selectedText === null) return;
  const page = h.getContextPage();

  try {
    await h.writeClipboardText(selectedText);
  } catch (error) {
    console.error("No se pudo copiar la selección al portapapeles:", error);
    h.showToast("No se pudo acceder al portapapeles.");
    hideAllContextMenus();
    return;
  }

  if (cut) {
    const location = findNodeLocation(page.blocks, blockId);
    if (location) {
      const block = location.parentList[location.index];
      const content = getVisibleBlockContent(block.content);
      const { start, end } = h.getSelectionRange();
      setVisibleBlockContent(block, content.slice(0, start) + content.slice(end));
      await h.savePage(page);
      h.renderBlocks();
    }
  }
  hideAllContextMenus();
}

function deleteContextSelection(): void {
  const h = getHost();
  const blockId = h.getTargetBlockId();
  if (!blockId || h.getSelectedContextText() === null) return;
  const page = h.getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (location) {
    const block = location.parentList[location.index];
    const content = getVisibleBlockContent(block.content);
    const { start, end } = h.getSelectionRange();
    setVisibleBlockContent(block, content.slice(0, start) + content.slice(end));
    void h.savePage(page);
    h.renderBlocks();
  }
  hideAllContextMenus();
}

/**
 * Lee el portapapeles para el menú (fuera del evento paste no hay
 * clipboardData): en el navegador se intenta la lectura rica de la Clipboard
 * API (con límite de tiempo); en Tauri se omite porque navigator.clipboard.read()
 * pide permiso al WebView2 en Windows y ese permiso no es necesario: el plugin
 * clipboard-manager ya está autorizado en capabilities/default.json. El
 * pegado con formato rico por teclado sigue usando event.clipboardData.
 */
async function readClipboardForPaste(): Promise<{ text: string; html: string } | null> {
  const h = getHost();
  try {
    const clipboard = navigator.clipboard;
    if (!h.isTauri() && clipboard?.read) {
      const richRead = (async (): Promise<{ text: string; html: string } | null> => {
        const items = await clipboard.read();
        let text = "";
        let html = "";
        for (const item of items) {
          if (item.types.includes("text/plain")) {
            text = await (await item.getType("text/plain")).text();
          }
          if (item.types.includes("text/html")) {
            html = await (await item.getType("text/html")).text();
          }
        }
        return { text, html };
      })();
      const rich = await Promise.race([
        richRead.catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (rich && (rich.text || rich.html)) return rich;
    }
  } catch {
    // Sin permiso o API no disponible: sigue el respaldo de solo texto.
  }
  try {
    if (h.isTauri()) {
      const text = await h.readClipboardText();
      return { text, html: "" };
    }
    if (navigator.clipboard?.readText) {
      return { text: await navigator.clipboard.readText(), html: "" };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Pegado desde el menú contextual. Con formato: el HTML del portapapeles se
 * convierte con lista blanca a Markdown y las listas de bullets usan el
 * flujo de reconstrucción jerárquica del editor. Sin formato: solo el
 * text/plain crudo. En ambos casos el resultado vive en el modelo Markdown,
 * nunca HTML del portapapeles inyectado directo al DOM.
 */
async function pasteContextSelection(withFormat: boolean): Promise<void> {
  const h = getHost();
  const blockId = h.getTargetBlockId();
  hideAllContextMenus();
  if (!blockId) return;
  const page = h.getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;
  const block = location.parentList[location.index];
  // En un bloque de imagen el pegado vive en su propio flujo auditado; aquí
  // el pegado de texto no debe tocar el contenido de imagen.
  if (block.type === "image") return;

  // En Tauri, usar el mismo camino que Ctrl+V: el plugin readImage ya tiene
  // permiso concedido (clipboard-manager:allow-read-image) y no dispara el
  // diálogo de permisos del WebView. force=true evita el debounce del pegado
  // por teclado; si no hay imagen, readImage falla en silencio y se continúa
  // con la ruta de texto de abajo.
  if (h.isTauri() && await h.pasteNativeClipboardImage(blockId, true, page)) return;

  const content = getVisibleBlockContent(block.content);
  const clipboard = await readClipboardForPaste();
  const payload = clipboard ? (withFormat
    ? (clipboard.html ? h.sanitizePastedHtmlToMarkdown(clipboard.html) || clipboard.text : clipboard.text)
    : clipboard.text) : "";
  if (!payload.trim()) {
    if (!clipboard) h.showToast(translate("No se pudo acceder al portapapeles."));
    return;
  }

  if (withFormat && /^\s*(?:[-*+]|\d+\.)\s+/m.test(payload)) {
    await h.pasteBulletClipboard(blockId, payload, page);
    return;
  }

  const { start, end } = h.getSelectionRange();
  const caret = Math.min(end, content.length);
  setVisibleBlockContent(block, content.slice(0, start) + payload + content.slice(caret));
  await h.savePage(page);
  h.renderBlocks();
}

async function copyOrCutContextTarget(cut: boolean): Promise<void> {
  const h = getHost();
  const blockId = h.getTargetBlockId();
  if (!blockId) return;
  const page = h.getContextPage();
  const selectedBulletIds = h.getSelectedBulletIds();
  if (selectedBulletIds.length > 1) {
    try {
      const roots = getSelectedBlockRoots(page.blocks, new Set(selectedBulletIds));
      const markdown = roots.map((root) => h.serializeBlockSubtree(root)).join("\n");
      await h.writeClipboardText(markdown);
      if (cut) await h.deleteSelectedBullets(page);
      else h.showToast("Bullets seleccionados copiados.");
    } catch (error) {
      console.error("No se pudieron copiar los bullets seleccionados:", error);
      h.showToast("No se pudieron copiar los bullets seleccionados.");
    }
    hideAllContextMenus();
    return;
  }
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) {
    hideAllContextMenus();
    return;
  }
  const block = location.parentList[location.index];

  try {
    await h.writeClipboardText(h.serializeBlockSubtree(block));
  } catch (error) {
    console.error("No se pudo copiar el contenido al portapapeles:", error);
    h.showToast("No se pudo acceder al portapapeles.");
    hideAllContextMenus();
    return;
  }

  if (cut) {
    page.blocks = removeBlock(page.blocks, blockId);
    void h.savePage(page);
    h.renderBlocks();
  }
  hideAllContextMenus();
}

/** Cableado de las acciones de los ítems `ctx-*`. */
function wireContextMenuActions(): void {
  const h = getHost();

  document.getElementById("ctx-text-copy")?.addEventListener("click", () => {
    void copyOrCutContextSelection(false);
  });
  document.getElementById("ctx-copy-bullets")?.addEventListener("click", () => {
    void h.copySelectedBullets();
    hideAllContextMenus();
  });
  document.getElementById("ctx-text-cut")?.addEventListener("click", () => {
    void copyOrCutContextSelection(true);
  });
  document.getElementById("ctx-text-delete")?.addEventListener("click", deleteContextSelection);
  ctxIndentBtn?.addEventListener("click", () => {
    const currentPage = h.getCurrentPage();
    const blockId = h.getTargetBlockId();
    const ids = h.getSelectedBulletIds().length ? h.getSelectedBulletIds() : (blockId ? [blockId] : []);
    if (ids.length === 0) return;
    const previousTree = currentPage.blocks;
    const newTree = indentBlocks(previousTree, new Set(ids));
    if (!newTree) return;
    currentPage.blocks = newTree;
    h.captureHistory(currentPage, previousTree);
    void h.savePage(currentPage);
    h.renderBlocks();
    contextMenu.classList.remove("visible");
  });
  ctxOutdentBtn?.addEventListener("click", () => {
    const currentPage = h.getCurrentPage();
    const blockId = h.getTargetBlockId();
    const ids = h.getSelectedBulletIds().length ? h.getSelectedBulletIds() : (blockId ? [blockId] : []);
    if (ids.length === 0) return;
    const previousTree = currentPage.blocks;
    const newTree = outdentBlocks(previousTree, new Set(ids));
    if (!newTree) return;
    currentPage.blocks = newTree;
    h.captureHistory(currentPage, previousTree);
    void h.savePage(currentPage);
    h.renderBlocks();
    contextMenu.classList.remove("visible");
  });
  document.getElementById("ctx-text-paste")?.addEventListener("click", () => {
    void pasteContextSelection(true);
  });
  document.getElementById("ctx-text-paste-plain")?.addEventListener("click", () => {
    void pasteContextSelection(false);
  });
  document.getElementById("ctx-text-equation")?.addEventListener("click", openEquationEditorFromContext);
  document.getElementById("ctx-insert-template")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    hideAllContextMenus();
    if (blockId) h.openTemplatePicker(blockId);
  });
  document.getElementById("ctx-insert-callout")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    hideAllContextMenus();
    if (blockId) h.openCalloutPicker(blockId);
  });

  // Format toolbar in context menu
  contextMenu.querySelectorAll<HTMLButtonElement>(".fmt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const blockId = h.getTargetBlockId();
      if (!blockId) return;
      const page = h.getContextPage();
      const fmt = btn.dataset.fmt as "bold" | "italic" | "underline" | "strike" | "code";
      const loc = findNodeLocation(page.blocks, blockId);
      if (loc) {
        const node = loc.parentList[loc.index];
        const range = h.getSelectionRange();
        setVisibleBlockContent(node, applyFormatting(
          getVisibleBlockContent(node.content),
          fmt,
          range.start,
          range.end
        ));
        void h.savePage(page);
        h.renderBlocks();
      }
      hideAllContextMenus();
    });
  });

  // Cloze Deletion Context Action
  document.getElementById("ctx-cloze")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const loc = findNodeLocation(page.blocks, blockId);
    if (loc) {
      const node = loc.parentList[loc.index];
      const { start, end } = h.getSelectionRange();
      const text = getVisibleBlockContent(node.content);
      if (end > start && end <= text.length) {
        const selected = text.slice(start, end);
        setVisibleBlockContent(node, text.slice(0, start) + `==${selected}==` + text.slice(end));
      } else {
        setVisibleBlockContent(node, `==${text}==`);
      }
      // El propio `==...==` ya genera tarjeta; no añadir `#card` si el bloque ya
      // era una tarjeta (p. ej. con `::`) para no cambiar su huella.
      if (!isFlashcardBlockContent(node.content)) {
        setVisibleBlockContent(node, `${getVisibleBlockContent(node.content)} #card`);
      }
      h.ensureBlockCreatedAt(node);
      void h.savePage(page);
      h.renderBlocks();
    }
    hideAllContextMenus();
  });

  // Cloze individual: cada {{...}} genera su propia tarjeta (hermanas del bloque).
  document.getElementById("ctx-cloze-individual")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const loc = findNodeLocation(page.blocks, blockId);
    if (loc) {
      const node = loc.parentList[loc.index];
      const { start, end } = h.getSelectionRange();
      const text = getVisibleBlockContent(node.content);
      if (end > start && end <= text.length) {
        const selected = text.slice(start, end);
        setVisibleBlockContent(node, text.slice(0, start) + `{{${selected}}}` + text.slice(end));
      } else {
        setVisibleBlockContent(node, `{{${text}}}`);
      }
      // `{{...}}` ya genera tarjeta por sí mismo: no se añade `#card`.
      h.ensureBlockCreatedAt(node);
      void h.savePage(page);
      h.renderBlocks();
    }
    hideAllContextMenus();
  });

  // Convert to Flashcard
  document.getElementById("ctx-flashcard")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const loc = findNodeLocation(page.blocks, blockId);
    if (loc) {
      const node = loc.parentList[loc.index];
      // Misma regla que el atajo: `::`, cloze y oclusiones ya son tarjetas y
      // añadir `#card` cambiaría la pregunta y la huella del diario.
      if (isFlashcardBlockContent(node.content)) {
        h.showToast(translate("El bloque principal ya es una tarjeta o está vacío."));
      } else {
        const text = getVisibleBlockContent(node.content);
        setVisibleBlockContent(node, `${text} #card`);
        h.ensureBlockCreatedAt(node);
        void h.savePage(page);
        h.renderBlocks();
      }
    }
    hideAllContextMenus();
  });

  // Quita los marcadores de flashcard conservando el contenido del bullet.
  document.getElementById("ctx-remove-flashcard")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    const selectedBulletIds = h.getSelectedBulletIds();
    if (
      selectedBulletIds.length > 1 &&
      blockId &&
      selectedBulletIds.includes(blockId)
    ) {
      h.deleteFlashcardsInSelection();
      hideAllContextMenus();
      return;
    }
    if (!blockId) return;
    const page = h.getContextPage();
    const loc = findNodeLocation(page.blocks, blockId);
    if (loc) {
      const node = loc.parentList[loc.index];
      const next = isFlashcardBlockContent(node.content)
        ? removeFlashcardMarkers(node.content)
        : node.content;
      if (next === node.content) {
        h.showToast("Este bullet no es una flashcard.");
      } else {
        node.content = next;
        void h.savePage(page);
        h.renderBlocks();
        h.showToast(translate("Flashcard eliminada; el contenido se conservó."));
      }
    }
    hideAllContextMenus();
  });

  // Toggle Task
  document.getElementById("ctx-task")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const loc = findNodeLocation(page.blocks, blockId);
    if (loc) {
      const node = loc.parentList[loc.index];
      node.content = toggleTaskStatus(node.content);
      void h.savePage(page);
      h.renderBlocks();
    }
    hideAllContextMenus();
  });

  // Task due date
  document.getElementById("ctx-due-date")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const location = findNodeLocation(page.blocks, blockId);
    if (!location) return;
    const dueDate = h.parseTaskDueDate(location.parentList[location.index].content);
    const pageTitle = page.title;
    hideAllContextMenus();
    void h.promptTaskDueDate(pageTitle, blockId, dueDate);
  });

  contextMenu.querySelectorAll<HTMLButtonElement>("[data-heading]").forEach((button) => {
    button.addEventListener("click", () => {
      const level = Number(button.dataset.heading);
      const blockId = h.getTargetBlockId();
      if (blockId && level >= 1 && level <= 6) h.applyHeading(blockId, level);
    });
  });

  contextMenu.querySelectorAll<HTMLButtonElement>(".context-color-swatch[data-color]").forEach((button) => {
    button.addEventListener("click", () => {
      const color = button.dataset.color;
      const mode = contextMenu.querySelector<HTMLInputElement>('input[name="context-color-mode"]:checked')?.value;
      const blockId = h.getTargetBlockId();
      if (blockId && color && (mode === "text" || mode === "background")) {
        h.applyBlockColor(blockId, color, mode);
      }
    });
  });

  document.getElementById("ctx-clear-color")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    h.setBlockProperty(blockId, "color", null, page);
    h.setBlockProperty(blockId, "background-color", null, page);
    void h.savePage(page);
    h.renderBlocks();
    hideAllContextMenus();
  });

  // Clear inline formatting (bold, italic, underline, strike, code, cloze)
  document.getElementById("ctx-clear-format")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const selectedBulletIds = h.getSelectedBulletIds();
    const targets = selectedBulletIds.length > 1 && selectedBulletIds.includes(blockId)
      ? selectedBulletIds
      : [blockId];
    const range = h.getSelectionRange();
    targets.forEach((targetId) => {
      const loc = findNodeLocation(page.blocks, targetId);
      if (!loc) return;
      const node = loc.parentList[loc.index];
      const isMulti = targets.length > 1;
      const targetRange = isMulti ? { start: 0, end: 0 } : range;
      setVisibleBlockContent(node, clearFormatting(
        getVisibleBlockContent(node.content),
        targetRange.start,
        targetRange.end
      ));
      // «Limpiar formato» también quita el encabezado: es una propiedad del
      // bloque, no formato inline, y antes sobrevivía a esta acción.
      h.setBlockProperty(targetId, "heading", null, page);
    });
    void h.savePage(page);
    h.renderBlocks();
    hideAllContextMenus();
  });

  document.getElementById("ctx-clear-heading")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    h.applyHeading(blockId, null);
  });

  // Move Up
  document.getElementById("ctx-move-up")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const updated = moveBlockUp(page.blocks, blockId);
    if (updated) {
      page.blocks = updated;
      void h.savePage(page);
      h.renderBlocks();
    }
    hideAllContextMenus();
  });

  // Move Down
  document.getElementById("ctx-move-down")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    const page = h.getContextPage();
    const updated = moveBlockDown(page.blocks, blockId);
    if (updated) {
      page.blocks = updated;
      void h.savePage(page);
      h.renderBlocks();
    }
    hideAllContextMenus();
  });

  document.getElementById("ctx-copy")?.addEventListener("click", () => {
    void copyOrCutContextTarget(false);
  });
  document.getElementById("ctx-cut")?.addEventListener("click", () => {
    void copyOrCutContextTarget(true);
  });

  document.getElementById("ctx-delete")?.addEventListener("click", () => {
    const h2 = getHost();
    const page = h2.getContextPage();
    if (h2.getSelectedBulletIds().length > 1) {
      void h2.deleteSelectedBullets(page);
      hideAllContextMenus();
      return;
    }
    const blockId = h2.getTargetBlockId();
    if (!blockId) return;
    const location = findNodeLocation(page.blocks, blockId);
    if (!location) {
      hideAllContextMenus();
      return;
    }
    page.blocks = removeBlock(page.blocks, blockId);
    void h2.savePage(page);
    h2.renderBlocks();
    hideAllContextMenus();
  });

  document.getElementById("ctx-insert-image")?.addEventListener("click", () => {
    const blockId = h.getTargetBlockId();
    if (!blockId) return;
    h.openImagePicker(blockId);
    hideAllContextMenus();
  });

  document.getElementById("ctx-image-occlusion")?.addEventListener("click", () => {
    const targetBlockId = h.getTargetBlockId();
    const source = h.getImageSource();
    hideAllContextMenus();
    if (targetBlockId && source) h.openImageOcclusionEditor(targetBlockId, source);
  });
}
