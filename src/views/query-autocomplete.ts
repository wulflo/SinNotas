/**
 * Autocompletado de `{{query …}}` del editor: detecta el token abierto bajo el
 * caret, ofrece propiedades, valores y títulos de la bóveda, pinta el menú y
 * sustituye la sugerencia elegida.
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para el editor activo,
 * la bóveda/propiedades, el caret, la serialización y el render del árbol.
 */
import { translate } from "../i18n";
import { matchesShortcut } from "../shortcuts";
import type { BlockNode, PageData } from "../types";
import type { NodeLocation } from "../editor/tree-engine";
import { allPagesPropertyKeys, pagePropertyValue } from "./all-pages-properties";
import {
  buildQuerySuggestions,
  queryTokenBeforeCaret,
  type QuerySuggestion,
} from "./query-suggestions";
import { ensureWikilinkTitleIndex } from "./wikilink-autocomplete";

/** Dependencias de `desktop.ts` que el autocompletado consulta en vivo. */
export interface QueryAutocompleteHost {
  /** Todas las notas de la bóveda (índice de títulos y propiedades). */
  getPages(): PageData[];
  /** Versión estructural: los índices solo se regeneran si cambió. */
  getMutationVersion(): number;
  /** Serializa el contenido visible del editor a Markdown. */
  serializeEditorContent(editor: HTMLElement): string;
  /** Offset del caret dentro del editor. */
  getCaretOffset(editor: HTMLElement): number;
  /** Coloca el caret tras completar una sugerencia. */
  setCaretOffset(editor: HTMLElement, offset: number): void;
  /** Nota que contiene el bloque, si sigue en el árbol actual. */
  findPageForBlock(blockId: string): PageData | null;
  findNodeLocation(blocks: BlockNode[], blockId: string): NodeLocation | null;
  /** Escribe el contenido visible del nodo (conserva prefijo y propiedades). */
  setVisibleBlockContent(node: BlockNode, content: string): void;
  savePage(page: PageData): Promise<void>;
  renderBlocksTree(): void;
}

let configuredHost: QueryAutocompleteHost | null = null;

export function configureQueryAutocomplete(next: QueryAutocompleteHost): void {
  configuredHost = next;
}

function getHost(): QueryAutocompleteHost {
  if (!configuredHost) throw new Error("query-autocomplete: falta configureQueryAutocomplete()");
  return configuredHost;
}

interface QueryAutocompleteState {
  editor: HTMLElement;
  blockId: string;
  tokenStart: number;
  cursorEnd: number;
  selectedIndex: number;
  suggestions: QuerySuggestion[];
}

let queryAutocompleteMenu: HTMLDivElement | null = null;
let queryAutocompleteSearch: HTMLInputElement | null = null;
let queryAutocompleteOptions: HTMLDivElement | null = null;
let queryAutocompleteState: QueryAutocompleteState | null = null;
let queryPropertyKeys: string[] | null = null;
let queryPropertyKeysStructural = -1;

function getQueryAutocompleteMenu(): HTMLDivElement {
  if (queryAutocompleteMenu) return queryAutocompleteMenu;

  const menu = document.createElement("div");
  // Reutiliza el estilo del autocompletado de [[…]]: mismo lenguaje visual.
  menu.className = "wikilink-autocomplete query-autocomplete";
  menu.hidden = true;

  // Cuadro de búsqueda propio: con bóvedas grandes la lista se filtra aquí
  // (tope de 8 opciones) en vez de renderizar todos los títulos.
  const search = document.createElement("input");
  search.type = "search";
  search.className = "query-autocomplete-search";
  search.placeholder = translate("Buscar propiedad o título…");
  search.setAttribute("aria-label", translate("Buscar propiedad o título…"));
  search.autocomplete = "off";
  search.spellcheck = false;
  search.addEventListener("input", () => {
    const state = queryAutocompleteState;
    if (!state) return;
    state.suggestions = suggestionsForToken(search.value);
    state.selectedIndex = 0;
    renderQueryMenuOptions(state.suggestions, 0);
  });
  search.addEventListener("keydown", (event) => {
    const state = queryAutocompleteState;
    if (!state) return;
    const total = state.suggestions.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (total === 0) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      state.selectedIndex = (state.selectedIndex + delta + total) % total;
      renderQueryMenuOptions(state.suggestions, state.selectedIndex);
      queryAutocompleteOptions
        ?.querySelector<HTMLElement>(".wikilink-autocomplete-option.selected")
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const selected = state.suggestions[state.selectedIndex];
      if (selected) completeQuerySuggestion(selected.insert);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideQueryAutocomplete();
      state.editor.focus();
    }
  });

  const options = document.createElement("div");
  options.className = "query-options";
  options.setAttribute("role", "listbox");

  menu.append(search, options);
  document.body.appendChild(menu);
  queryAutocompleteMenu = menu;
  queryAutocompleteSearch = search;
  queryAutocompleteOptions = options;
  return menu;
}

export function hideQueryAutocomplete(): void {
  if (queryAutocompleteMenu) queryAutocompleteMenu.hidden = true;
  queryAutocompleteState = null;
}

/** ¿Hay un menú de query visible? Lo consulta el teclado del editor. */
export function isQueryAutocompleteOpen(): boolean {
  return Boolean(
    queryAutocompleteState && queryAutocompleteMenu && !queryAutocompleteMenu.hidden
  );
}

function suggestionsForToken(token: string): QuerySuggestion[] {
  return buildQuerySuggestions(token, {
    titles: ensureWikilinkTitleIndex().map((entry) => entry.title),
    propertyKeys: queryPropertyKeyIndex(),
    propertyValues: queryPropertyValueIndex,
  });
}

function renderQueryMenuOptions(
  suggestions: readonly QuerySuggestion[],
  selectedIndex: number
): void {
  const list = queryAutocompleteOptions;
  if (!list) return;
  list.replaceChildren();
  if (suggestions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "wikilink-autocomplete-empty";
    empty.textContent = translate("No hay coincidencias.");
    list.appendChild(empty);
    return;
  }
  suggestions.forEach((suggestion, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = `wikilink-autocomplete-option${index === selectedIndex ? " selected" : ""}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(index === selectedIndex));
    option.dataset.index = String(index);
    option.dataset.insert = suggestion.insert;
    const label = document.createElement("span");
    label.textContent =
      suggestion.kind === "property"
        ? `prop: ${suggestion.label}`
        : suggestion.kind === "value"
          ? `= ${suggestion.label}`
          : suggestion.label;
    option.appendChild(label);
    if (suggestion.hint) {
      const hint = document.createElement("span");
      hint.className = "query-autocomplete-hint";
      hint.textContent = suggestion.hint;
      option.appendChild(hint);
    }
    option.addEventListener("pointerdown", (event) => event.preventDefault());
    option.addEventListener("click", () => completeQuerySuggestion(suggestion.insert));
    list.appendChild(option);
  });
}

function queryPropertyKeyIndex(): string[] {
  const host = getHost();
  const structural = host.getMutationVersion();
  if (queryPropertyKeys && queryPropertyKeysStructural === structural) return queryPropertyKeys;
  queryPropertyKeys = allPagesPropertyKeys(host.getPages());
  queryPropertyKeysStructural = structural;
  return queryPropertyKeys;
}

/** Valores distintos de una propiedad; O(notas) solo mientras se escribe el valor. */
function queryPropertyValueIndex(key: string): string[] {
  const values = new Set<string>();
  for (const page of getHost().getPages()) {
    const value = pagePropertyValue(page, key)?.trim();
    if (value) values.add(value);
  }
  return [...values].sort((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base" })
  );
}

export function updateQueryAutocomplete(editor: HTMLElement, blockId: string): void {
  const host = getHost();
  const content = host.serializeEditorContent(editor);
  const cursorEnd = host.getCaretOffset(editor);
  const token = queryTokenBeforeCaret(content.slice(0, cursorEnd));
  if (!token) {
    if (queryAutocompleteState?.editor === editor) hideQueryAutocomplete();
    return;
  }

  const selection = window.getSelection();
  const caretRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  if (!caretRange || !editor.contains(caretRange.startContainer)) {
    hideQueryAutocomplete();
    return;
  }
  caretRange.collapse(false);
  const caretRect = caretRange.getBoundingClientRect();

  const suggestions = suggestionsForToken(token.token);
  if (suggestions.length === 0) {
    hideQueryAutocomplete();
    return;
  }

  queryAutocompleteState = {
    editor,
    blockId,
    tokenStart: token.start,
    cursorEnd,
    selectedIndex: 0,
    suggestions,
  };
  const menu = getQueryAutocompleteMenu();
  // Si el foco ya está en el buscador del menú, no se pisa lo que escribe.
  if (queryAutocompleteSearch && document.activeElement !== queryAutocompleteSearch) {
    queryAutocompleteSearch.value = token.token;
  }
  renderQueryMenuOptions(suggestions, 0);

  menu.hidden = false;
  const left = Math.max(8, Math.min(caretRect.left, window.innerWidth - 320));
  const top = Math.min(caretRect.bottom + 4, window.innerHeight - menu.offsetHeight - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, top)}px`;
}

/**
 * Sustituye el token actual por la sugerencia. Se escribe en el DOM del editor
 * y se emite `input` para que el guardado diferido y el render de Markdown
 * sigan el mismo camino que una tecla.
 */
function completeQuerySuggestion(insert: string): void {
  const state = queryAutocompleteState;
  if (!state) return;
  const host = getHost();
  const content = host.serializeEditorContent(state.editor);
  // Sin espacio entre `query` y el token, se añade uno al completar.
  const needsSpace =
    state.tokenStart > 0 && !/\s/.test(content[state.tokenStart - 1] ?? "");
  const insertText = needsSpace ? ` ${insert}` : insert;
  const nextContent =
    content.slice(0, state.tokenStart) + insertText + content.slice(state.cursorEnd);
  state.editor.focus();
  state.editor.textContent = nextContent;
  host.setCaretOffset(state.editor, state.tokenStart + insertText.length);
  state.editor.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "insertText", data: insert })
  );
  updateQueryAutocomplete(state.editor, state.blockId);
}

/** Abre el bloque `{{query}}` en edición con el token elegido y su menú. */
export function openQueryStarter(blockId: string, token: string): void {
  const host = getHost();
  const page = host.findPageForBlock(blockId);
  const location = page ? host.findNodeLocation(page.blocks, blockId) : null;
  if (!page || !location) return;
  const node = location.parentList[location.index];
  host.setVisibleBlockContent(node, token ? `{{query ${token}}}` : "{{query }}");
  void host.savePage(page);
  host.renderBlocksTree();
  const item = [...document.querySelectorAll<HTMLElement>(".block-item")]
    .find((candidate) => candidate.dataset.id === blockId);
  const editor = item?.querySelector<HTMLElement>(".block-editor");
  if (!editor) return;
  editor.focus();
  // El foco puede conservar el contenedor ya renderizado: se deja el texto
  // crudo (coincide con lo guardado) para poder autocompletar sobre él.
  const raw = token ? `{{query ${token}}}` : "{{query }}";
  editor.textContent = raw;
  // El caret va DENTRO de la query (antes de `}}`), que es donde se escribe.
  host.setCaretOffset(editor, raw.endsWith("}}") ? raw.length - 2 : raw.length);
  updateQueryAutocomplete(editor, blockId);
  // El chip es una acción gráfica: el foco pasa al buscador del menú.
  queryAutocompleteSearch?.focus();
}

/**
 * Teclas del menú (Escape, flechas, Enter/Tab). Devuelve true si consumió el
 * evento para que el editor no procese la tecla.
 */
export function handleQueryAutocompleteKeyDown(event: KeyboardEvent, editor: HTMLElement): boolean {
  if (
    queryAutocompleteState?.editor !== editor ||
    !queryAutocompleteMenu ||
    queryAutocompleteMenu.hidden
  ) {
    return false;
  }
  const options = Array.from(
    queryAutocompleteMenu.querySelectorAll<HTMLButtonElement>(".wikilink-autocomplete-option")
  );
  if (matchesShortcut(event, "escape")) {
    event.preventDefault();
    hideQueryAutocomplete();
    return true;
  }
  if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length > 0) {
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    queryAutocompleteState.selectedIndex =
      (queryAutocompleteState.selectedIndex + delta + options.length) % options.length;
    options.forEach((option, index) => {
      const selected = index === queryAutocompleteState?.selectedIndex;
      option.classList.toggle("selected", selected);
      option.setAttribute("aria-selected", String(selected));
    });
    options[queryAutocompleteState.selectedIndex].scrollIntoView({ block: "nearest" });
    return true;
  }
  if ((event.key === "Enter" || event.key === "Tab") && options.length > 0) {
    event.preventDefault();
    const selected = options[queryAutocompleteState.selectedIndex];
    if (selected.dataset.insert) completeQuerySuggestion(selected.dataset.insert);
    return true;
  }
  return false;
}

/**
 * Cierre al perder el foco del editor. El foco puede pasar al buscador del
 * propio menú: se comprueba en el siguiente tick para no cerrarlo.
 */
export function handleQueryAutocompleteEditorBlur(editor: HTMLElement): void {
  if (queryAutocompleteState?.editor !== editor) return;
  window.setTimeout(() => {
    if (queryAutocompleteState?.editor !== editor) return;
    if (queryAutocompleteMenu?.contains(document.activeElement)) return;
    hideQueryAutocomplete();
  }, 0);
}

/**
 * Cierre al pulsar fuera del menú. Un clic dentro del editor no lo cierra:
 * el propio editor actualiza el token en `input`/`keyup`.
 */
export function handleQueryAutocompleteOutsidePointerDown(target: EventTarget | null): void {
  if (!queryAutocompleteMenu || queryAutocompleteMenu.hidden) return;
  if (
    target instanceof Node &&
    !queryAutocompleteMenu.contains(target) &&
    !(target instanceof Element && target.closest(".block-editor"))
  ) {
    hideQueryAutocomplete();
  }
}
