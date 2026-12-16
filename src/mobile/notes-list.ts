/**
 * Lista de notas de un mazo en Mobile: árbol, búsqueda, paginación y pintado
 * por lotes. Extraída de `review-app.ts` con un `Host` explícito.
 */
import {
  buildDeckTree,
  flattenDeckRows,
  searchDeckTree,
  visibleDeckRoots,
  type DeckNode,
} from "../views/flashcard-decks";
import { NOTES_RENDER_CHUNK, paginateNotes } from "./notes-pagination";

export interface NotesListPagination {
  container: HTMLElement;
  previous: HTMLButtonElement;
  next: HTMLButtonElement;
  info: HTMLElement;
}

export interface NotesListHost {
  getNotesList(): HTMLElement;
  getPagination(): NotesListPagination;
  getPagesWithCards(): string[];
  getCardCount(title: string): number;
  getSearch(): string;
  isCollapsed(id: string): boolean;
  getRequestedPage(): number;
  setPagination(current: number, total: number): void;
  appendRow(node: DeckNode, depth: number, matched: boolean): void;
  /** Invalida los lotes del render anterior. */
  nextRenderToken(): number;
  isCurrentToken(token: number): boolean;
}

/** Pinta las notas de un mazo en lotes por fotograma. */
export function renderNotesList(
  host: NotesListHost,
  options: { resetScroll?: boolean } = {}
): void {
  // Cada render invalida los lotes del anterior. Con cientos de notas, añadir
  // todas las filas de golpe bloqueaba el WebView y el modal parecía colapsar.
  const renderToken = host.nextRenderToken();
  const list = host.getNotesList();
  const previousScroll = list.scrollTop;
  const pages = host.getPagesWithCards();

  const tree = buildDeckTree(pages, {
    cardCount: (title) => host.getCardCount(title),
  });
  const search = searchDeckTree(tree, host.getSearch());
  const visibleRoots = visibleDeckRoots(tree, search);

  // Se pagina por mazos raíz completos; al expandir uno, sus hijos bajan con
  // él y nunca quedan separados entre dos páginas.
  const page = paginateNotes(visibleRoots, host.getRequestedPage());
  host.setPagination(page.currentPage, page.totalPages);

  const pagination = host.getPagination();
  pagination.container.hidden = page.totalPages <= 1;
  pagination.previous.disabled = page.currentPage <= 1;
  pagination.next.disabled = page.currentPage >= page.totalPages;
  pagination.info.textContent = `Página ${page.currentPage} de ${page.totalPages}`;

  list.replaceChildren();
  if (options.resetScroll) list.scrollTop = 0;
  if (pages.length === 0) {
    pagination.container.hidden = true;
    const empty = document.createElement("p");
    empty.className = "mobile-notes-empty";
    empty.textContent = "No hay notas con tarjetas en esta bóveda.";
    list.appendChild(empty);
    return;
  }
  if (visibleRoots.length === 0) {
    pagination.container.hidden = true;
    const empty = document.createElement("p");
    empty.className = "mobile-notes-empty";
    empty.textContent = "Ningún mazo ni nota coincide con la búsqueda.";
    list.appendChild(empty);
    return;
  }

  const rows = flattenDeckRows(page.items, search, (nodeId) => host.isCollapsed(nodeId));

  // Carga escalonada: la página se pinta en lotes pequeños por fotograma.
  const appendChunk = (startIndex: number): void => {
    if (!host.isCurrentToken(renderToken)) return;
    const end = Math.min(startIndex + NOTES_RENDER_CHUNK, rows.length);
    for (let index = startIndex; index < end; index++) {
      const row = rows[index];
      host.appendRow(row.node, row.depth, search.matched.has(row.node.id));
    }
    if (end < rows.length) {
      window.requestAnimationFrame(() => appendChunk(end));
    } else if (!options.resetScroll) {
      // Mantiene la posición al marcar una casilla o contraer un mazo.
      list.scrollTop = previousScroll;
    }
  };
  appendChunk(0);
}
