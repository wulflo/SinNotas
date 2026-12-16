/**
 * Selector paginado reutilizable de notas y mazos: el mismo árbol que usa el
 * editor de mazos (búsqueda, contracción de submazos y paginación por raíces)
 * compartido por las acciones de borrado de flashcards.
 *
 * Se extrajo de `desktop.ts` con un `Host` para el gestor de tarjetas y la
 * caché del escaneo de la bóveda.
 */
import { translate } from "../i18n";
import { DECK_SEPARATOR, normalizeDeckTitle } from "../deck-title";
import {
  buildDeckTree,
  collectDeckPageTitles,
  compareDeckNodesByName,
  flattenDeckRows,
  getDeckSelectionState,
  searchDeckTree,
  sortDeckTree,
  visibleDeckRoots,
  type DeckNode,
} from "./flashcard-decks";

/** Tope de mazos raíz visibles por página del selector. */
export const FLASHCARD_PAGES_PER_PAGE = 20;

export interface FlashcardScopePickerHost {
  /** Títulos de notas con tarjetas (según el gestor). */
  getPagesWithCards(): string[];
  getCardCountForPage(title: string): number;
  /** true si la caché de tarjetas está fresca para la bóveda actual. */
  isCacheFresh(): boolean;
  isLoading(): boolean;
  /** Lanza un escaneo de la bóveda y avisa al terminar. */
  requestScan(onDone: () => void): void;
}

let host: FlashcardScopePickerHost | null = null;

function getHost(): FlashcardScopePickerHost {
  if (!host) throw new Error("flashcard-scope-picker: falta configureFlashcardScopePicker()");
  return host;
}

export function configureFlashcardScopePicker(next: FlashcardScopePickerHost): void {
  host = next;
}

export interface FlashcardScopePickerOptions {
  listId: string;
  searchId: string;
  paginationId: string;
  prevId: string;
  nextId: string;
  infoId: string;
  statusId: string;
  emptyStatus: string;
  onRender?: () => void;
}

export interface FlashcardScopePicker {
  selectedTitles: Set<string>;
  render(): void;
}

export function createFlashcardScopePicker(options: FlashcardScopePickerOptions): FlashcardScopePicker {
  const h = getHost();
  const list = document.getElementById(options.listId) as HTMLDivElement | null;
  const search = document.getElementById(options.searchId) as HTMLInputElement | null;
  const pagination = document.getElementById(options.paginationId);
  const prev = document.getElementById(options.prevId) as HTMLButtonElement | null;
  const next = document.getElementById(options.nextId) as HTMLButtonElement | null;
  const info = document.getElementById(options.infoId);
  const status = document.getElementById(options.statusId);

  const selectedTitles = new Set<string>();
  const collapsedNodes = new Set<string>();
  let searchText = "";
  let currentPage = 1;

  const updateStatus = (): void => {
    if (!status) return;
    const count = selectedTitles.size;
    status.textContent = count === 0
      ? translate(options.emptyStatus)
      : `${count} ${count === 1 ? translate("nota seleccionada") : translate("notas seleccionadas")}`;
  };

  const setDeckSelection = (node: DeckNode, selected: boolean): void => {
    for (const title of collectDeckPageTitles(node)) {
      if (selected) selectedTitles.add(title);
      else selectedTitles.delete(title);
    }
  };

  const render = (): void => {
    options.onRender?.();
    if (!list) return;
    list.replaceChildren();

    const pages = h.getPagesWithCards();
    if (pages.length === 0) {
      // Con la caché fresca y vacía, `load()` llama a `onDone` de forma
      // síncrona: volver a escanear aquí produciría una recursión infinita.
      // Solo se escanea si la caché no es fresca y no hay una tarea en curso.
      const needsScan = !h.isCacheFresh() && !h.isLoading();
      if (needsScan) {
        h.requestScan(() => render());
      }
      const waiting = document.createElement("div");
      waiting.className = "settings-help";
      waiting.innerText = needsScan
        ? translate("Escaneando notas… la lista aparecerá en breve.")
        : translate("Sin tarjetas");
      list.appendChild(waiting);
      updateStatus();
      return;
    }

    const validTitles = new Set(pages.map((title) => normalizeDeckTitle(title).toLowerCase()));
    for (const title of [...selectedTitles]) {
      if (!validTitles.has(normalizeDeckTitle(title).toLowerCase())) selectedTitles.delete(title);
    }

    const tree = buildDeckTree(pages, {
      cardCount: (title) => h.getCardCountForPage(title),
    });
    sortDeckTree(tree, compareDeckNodesByName);
    const found = searchDeckTree(tree, searchText);
    const visibleRoots = visibleDeckRoots(tree, found);
    const totalPages = Math.max(1, Math.ceil(visibleRoots.length / FLASHCARD_PAGES_PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    if (pagination) pagination.hidden = totalPages <= 1;
    if (prev) prev.disabled = currentPage === 1;
    if (next) next.disabled = currentPage === totalPages;
    if (info) info.textContent = `Página ${currentPage} de ${totalPages}`;

    if (visibleRoots.length === 0) {
      const empty = document.createElement("div");
      empty.className = "settings-help";
      empty.innerText = translate("No hay mazos ni notas que coincidan con la búsqueda.");
      list.appendChild(empty);
      updateStatus();
      return;
    }

    const start = (currentPage - 1) * FLASHCARD_PAGES_PER_PAGE;
    const rows = flattenDeckRows(
      visibleRoots.slice(start, start + FLASHCARD_PAGES_PER_PAGE),
      found,
      (nodeId) => collapsedNodes.has(nodeId)
    );

    rows.forEach(({ node, depth }) => {
      const row = document.createElement("div");
      row.className = "flashcard-deck-row";
      row.style.setProperty("--deck-depth", String(depth));
      row.setAttribute("role", "treeitem");
      row.setAttribute("aria-level", String(depth + 1));
      row.title = node.path.join(DECK_SEPARATOR);

      if (node.children.length > 0) {
        const collapsed = collapsedNodes.has(node.id);
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "flashcard-deck-toggle";
        toggle.setAttribute("aria-label", collapsed ? "Expandir mazo" : "Contraer mazo");
        toggle.setAttribute("aria-expanded", String(!collapsed));
        toggle.textContent = collapsed ? "▸" : "▾";
        toggle.addEventListener("click", () => {
          if (collapsedNodes.has(node.id)) collapsedNodes.delete(node.id);
          else collapsedNodes.add(node.id);
          render();
        });
        row.appendChild(toggle);
      } else {
        const spacer = document.createElement("span");
        spacer.className = "flashcard-deck-toggle is-placeholder";
        spacer.setAttribute("aria-hidden", "true");
        row.appendChild(spacer);
      }

      const label = document.createElement("label");
      label.className = "flashcard-deck-label";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.setAttribute("aria-label", node.path.join(DECK_SEPARATOR));
      const state = getDeckSelectionState(node, (title) => selectedTitles.has(title));
      checkbox.checked = state === "checked";
      checkbox.indeterminate = state === "indeterminate";
      checkbox.addEventListener("change", () => {
        setDeckSelection(node, checkbox.checked);
        render();
      });
      const name = document.createElement("span");
      name.className = "flashcard-deck-name";
      name.textContent = node.name;
      label.append(checkbox, name);
      row.appendChild(label);

      const count = document.createElement("span");
      count.className = "flashcard-deck-count";
      const cardLabel = translate(node.totalCardCount === 1 ? "tarjeta" : "tarjetas");
      const noteLabel = translate(node.totalPageCount === 1 ? "nota" : "notas");
      count.textContent = node.totalPageCount > 1
        ? `${node.totalCardCount} ${cardLabel} · ${node.totalPageCount} ${noteLabel}`
        : `${node.totalCardCount} ${cardLabel}`;
      row.appendChild(count);
      list.appendChild(row);
    });

    updateStatus();
  };

  search?.addEventListener("input", () => {
    searchText = search.value.trim();
    currentPage = 1;
    render();
  });
  prev?.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage -= 1;
      render();
    }
  });
  next?.addEventListener("click", () => {
    currentPage += 1;
    render();
  });

  return { selectedTitles, render };
}
