import { statusIcon } from "../ui/status-icons";
/**
 * Autocompletado de `[[wikilinks]]` del editor: detecta el token abierto bajo
 * el caret, filtra títulos de la bóveda, pinta el menú y sustituye la
 * sugerencia elegida.
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para el editor activo,
 * la bóveda, el caret, la serialización y el render del árbol.
 */
import { translate } from "../i18n";
import { matchesShortcut } from "../shortcuts";
import { showToast } from "../ui/toast";
import type { BlockNode, CursorState, PageData } from "../types";
import type { NodeLocation } from "../editor/tree-engine";

/** Dependencias de `desktop.ts` que el autocompletado consulta en vivo. */
export interface WikilinkAutocompleteHost {
  /** Todas las notas de la bóveda (índice de títulos y creación). */
  getPages(): PageData[];
  /** Versión estructural: el índice de títulos solo se regenera si cambió. */
  getMutationVersion(): number;
  getPageByTitle(title: string): PageData | undefined;
  createPage(title: string): PageData;
  savePage(page: PageData): Promise<void>;
  /** Serializa el contenido visible del editor a Markdown. */
  serializeEditorContent(editor: HTMLElement): string;
  /** Offset del caret dentro del editor. */
  getCaretOffset(editor: HTMLElement): number;
  /** Nota que contiene el bloque, si sigue en el árbol actual. */
  findPageForBlock(blockId: string): PageData | null;
  findNodeLocation(blocks: BlockNode[], blockId: string): NodeLocation | null;
  /** Escribe el contenido visible del nodo (conserva prefijo y propiedades). */
  setVisibleBlockContent(node: BlockNode, content: string): void;
  /** Deja el caret listo para el próximo render del árbol. */
  setCursorState(cursor: CursorState): void;
  renderBlocksTree(): void;
  renderSidebar(): void;
}

let configuredHost: WikilinkAutocompleteHost | null = null;

export function configureWikilinkAutocomplete(next: WikilinkAutocompleteHost): void {
  configuredHost = next;
}

function getHost(): WikilinkAutocompleteHost {
  if (!configuredHost) throw new Error("wikilink-autocomplete: falta configureWikilinkAutocomplete()");
  return configuredHost;
}

interface WikilinkAutocompleteState {
  editor: HTMLElement;
  blockId: string;
  linkStart: number;
  cursorEnd: number;
  query: string;
  selectedIndex: number;
}

let wikilinkAutocompleteMenu: HTMLDivElement | null = null;
let wikilinkAutocompleteState: WikilinkAutocompleteState | null = null;

function getWikilinkAutocompleteMenu(): HTMLDivElement {
  if (wikilinkAutocompleteMenu) return wikilinkAutocompleteMenu;
  wikilinkAutocompleteMenu = document.createElement("div");
  wikilinkAutocompleteMenu.className = "wikilink-autocomplete";
  wikilinkAutocompleteMenu.setAttribute("role", "listbox");
  wikilinkAutocompleteMenu.hidden = true;
  document.body.appendChild(wikilinkAutocompleteMenu);
  return wikilinkAutocompleteMenu;
}

export function hideWikilinkAutocomplete(): void {
  if (wikilinkAutocompleteMenu) wikilinkAutocompleteMenu.hidden = true;
  wikilinkAutocompleteState = null;
}

/** Cierra el menú solo si pertenece a ese editor (p. ej. al perder el foco). */
export function hideWikilinkAutocompleteForEditor(editor: HTMLElement): void {
  if (wikilinkAutocompleteState?.editor === editor) hideWikilinkAutocomplete();
}

/** ¿Hay un menú de wikilinks visible? Lo consultan el teclado y el puntero. */
export function isWikilinkAutocompleteOpen(): boolean {
  return Boolean(
    wikilinkAutocompleteState && wikilinkAutocompleteMenu && !wikilinkAutocompleteMenu.hidden
  );
}

/** Entrada del índice de títulos de `[[…]]`: título canónico + su forma en
 * minúsculas (sin recalcular por tecla). */
export interface WikilinkTitleEntry {
  title: string;
  lower: string;
}

let wikilinkTitleIndex: WikilinkTitleEntry[] | null = null;
let wikilinkTitleIndexStructural = -1;

/**
 * Índice pre-ordenado de títulos para el autocompletado (3.3). Se reconstruye
 * solo cuando la versión ESTRUCTURAL del vault cambia (crear/borrar/renombrar
 * o volcado por deltas); las ediciones de contenido no lo tocan y la
 * comparación por tecla es O(1) antes del propio filtrado.
 * El array queda ordenado por título: los primeros 8 matches del recorrido
 * salen en el mismo orden que daba el `.sort()` anterior.
 */
export function ensureWikilinkTitleIndex(): WikilinkTitleEntry[] {
  const host = getHost();
  const structural = host.getMutationVersion();
  if (wikilinkTitleIndex && wikilinkTitleIndexStructural === structural) {
    return wikilinkTitleIndex;
  }
  wikilinkTitleIndex = host
    .getPages()
    .map((page) => ({ title: page.title, lower: page.title.toLocaleLowerCase() }))
    .sort((left, right) => left.title.localeCompare(right.title));
  wikilinkTitleIndexStructural = structural;
  return wikilinkTitleIndex;
}

export function updateWikilinkAutocomplete(editor: HTMLElement, blockId: string): void {
  const host = getHost();
  const content = host.serializeEditorContent(editor);
  const cursorEnd = host.getCaretOffset(editor);
  const linkStart = content.lastIndexOf("[[", cursorEnd - 1);
  if (
    linkStart < 0 ||
    content.slice(linkStart, cursorEnd).includes("]]") ||
    content.indexOf("]]", linkStart + 2) >= cursorEnd
  ) {
    if (wikilinkAutocompleteState?.editor === editor) hideWikilinkAutocomplete();
    return;
  }
  const query = content.slice(linkStart + 2, cursorEnd);
  if (/[\r\n\]]/.test(query)) {
    hideWikilinkAutocomplete();
    return;
  }

  const selection = window.getSelection();
  const caretRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  if (!caretRange || !editor.contains(caretRange.startContainer)) {
    hideWikilinkAutocompleteForEditor(editor);
    return;
  }
  caretRange.collapse(false);
  const caretRect = caretRange.getBoundingClientRect();
  const menu = getWikilinkAutocompleteMenu();
  // 3.3: el filtrado usa el índice PRE-ordenado y PRE-en-minúsculas de
  // títulos (regenerado cuando la bóveda cambia estructuralmente, no en cada
  // tecla: con 14k notas el sort por `localeCompare` por tecla era supersticioso).
  const index = ensureWikilinkTitleIndex();
  const lowerQuery = query.toLocaleLowerCase();
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matchingPages: string[] = [];
  let exactMatch = false;
  // La nota que se está editando no se sugiere a sí misma.
  const currentPageTitle = host.findPageForBlock(blockId)?.title.toLocaleLowerCase();
  for (const entry of index) {
    if (entry.lower === currentPageTitle) continue;
    if (!exactMatch && entry.lower === normalizedQuery) exactMatch = true;
    if (entry.lower.includes(lowerQuery) && matchingPages.length < 8) {
      matchingPages.push(entry.title);
    }
  }
  const entries: Array<{ title: string; create: boolean }> = [];
  if (query.trim() && !exactMatch) entries.push({ title: query.trim(), create: true });
  matchingPages.forEach((title) => entries.push({ title, create: false }));

  wikilinkAutocompleteState = {
    editor,
    blockId,
    linkStart,
    cursorEnd,
    query,
    selectedIndex: 0,
  };
  menu.replaceChildren();
  if (entries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "wikilink-autocomplete-empty";
    empty.textContent = translate("No hay notas coincidentes.");
    menu.appendChild(empty);
  } else {
    entries.forEach((entry, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = `wikilink-autocomplete-option${index === 0 ? " selected" : ""}`;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(index === 0));
      option.dataset.index = String(index);
      option.dataset.title = entry.title;
      option.dataset.create = String(entry.create);
      if (entry.create) {
        option.append(
          statusIcon("plus"),
          document.createTextNode(` ${translate("Crear nota")} "${entry.title}"`)
        );
      } else {
        option.append(statusIcon("file"), document.createTextNode(` ${entry.title}`));
      }
      option.addEventListener("pointerdown", (event) => event.preventDefault());
      option.addEventListener("click", () => {
        void completeWikilink(entry.title, entry.create);
      });
      menu.appendChild(option);
    });
  }

  menu.hidden = false;
  const left = Math.max(8, Math.min(caretRect.left, window.innerWidth - 320));
  const top = Math.min(caretRect.bottom + 4, window.innerHeight - menu.offsetHeight - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, top)}px`;
}

async function completeWikilink(title: string, create: boolean): Promise<void> {
  const state = wikilinkAutocompleteState;
  if (!state) return;
  const host = getHost();
  const safeTitle = title.trim().replace(/[\[\]\r\n]/g, "");
  if (!safeTitle) return;
  let page = host.getPageByTitle(safeTitle);
  if (!page && create) {
    page = host.createPage(safeTitle);
    host.renderSidebar();
  }
  if (!page) {
    hideWikilinkAutocomplete();
    return;
  }

  const targetPage = host.findPageForBlock(state.blockId);
  const location = targetPage ? host.findNodeLocation(targetPage.blocks, state.blockId) : null;
  if (!targetPage || !location) {
    hideWikilinkAutocomplete();
    return;
  }
  const content = host.serializeEditorContent(state.editor);
  const replacement = `[[${page.title}]]`;
  const nextContent = content.slice(0, state.linkStart) + replacement + content.slice(state.cursorEnd);
  host.setVisibleBlockContent(location.parentList[location.index], nextContent);
  const nextCaret = state.linkStart + replacement.length;
  hideWikilinkAutocomplete();
  host.setCursorState({ blockId: state.blockId, offset: nextCaret });
  try {
    await host.savePage(targetPage);
    host.renderBlocksTree();
  } catch (error) {
    console.error("No se pudo guardar el Wikilink en la nota:", error);
    showToast("No se pudo guardar el Wikilink.");
  }
}

/**
 * Teclas del menú (Escape, flechas y Enter). Devuelve true si consumió el
 * evento para que el editor no procese la tecla.
 */
export function handleWikilinkAutocompleteKeyDown(event: KeyboardEvent, editor: HTMLElement): boolean {
  if (
    wikilinkAutocompleteState?.editor !== editor ||
    !wikilinkAutocompleteMenu ||
    wikilinkAutocompleteMenu.hidden
  ) {
    return false;
  }
  const options = Array.from(
    wikilinkAutocompleteMenu.querySelectorAll<HTMLButtonElement>(".wikilink-autocomplete-option")
  );
  if (matchesShortcut(event, "escape")) {
    event.preventDefault();
    hideWikilinkAutocomplete();
    return true;
  }
  if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length > 0) {
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    wikilinkAutocompleteState.selectedIndex =
      (wikilinkAutocompleteState.selectedIndex + delta + options.length) % options.length;
    options.forEach((option, index) => {
      const selected = index === wikilinkAutocompleteState?.selectedIndex;
      option.classList.toggle("selected", selected);
      option.setAttribute("aria-selected", String(selected));
    });
    options[wikilinkAutocompleteState.selectedIndex].scrollIntoView({ block: "nearest" });
    return true;
  }
  if (event.key === "Enter" && options.length > 0) {
    event.preventDefault();
    const selected = options[wikilinkAutocompleteState.selectedIndex];
    if (selected.dataset.title) {
      void completeWikilink(selected.dataset.title, selected.dataset.create === "true");
    }
    return true;
  }
  return false;
}

/**
 * Cierre al pulsar fuera del menú. Un clic dentro del editor no lo cierra:
 * el propio editor actualiza el token en `input`/`keyup`.
 */
export function handleWikilinkAutocompleteOutsidePointerDown(target: EventTarget | null): void {
  if (!wikilinkAutocompleteMenu || wikilinkAutocompleteMenu.hidden) return;
  if (
    target instanceof Node &&
    !wikilinkAutocompleteMenu.contains(target) &&
    !(target instanceof Element && target.closest(".block-editor"))
  ) {
    hideWikilinkAutocomplete();
  }
}
