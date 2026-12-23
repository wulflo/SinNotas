/**
 * Lista de la papelera de notas: filtro incremental y paginación puras.
 *
 * La papelera puede acumular cientos de entradas; el panel solo monta una
 * página (ventana acotada) y filtra en memoria tras un debounce, sin volver a
 * pedir la lista por cada tecla (patrón de búsqueda incremental del repo).
 */
import type { TrashedNote } from "../tauri/commands";

/** Entradas por página del panel de papelera. */
export const TRASH_PAGE_SIZE = 10;

/** Filtra por título y ruta original; cada token debe aparecer (AND). */
export function filterTrashEntries(
  entries: readonly TrashedNote[],
  query: string
): TrashedNote[] {
  const tokens = query
    .trim()
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [...entries];
  return entries.filter((entry) => {
    const haystack = `${entry.title}\u0000${entry.originalPath}`.toLocaleLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

export interface TrashPage {
  items: TrashedNote[];
  page: number;
  totalPages: number;
  total: number;
}

/** Ventana de una página, con el índice acotado al rango válido. */
export function paginateTrash(
  entries: readonly TrashedNote[],
  page: number,
  pageSize = TRASH_PAGE_SIZE
): TrashPage {
  const size = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.max(1, Math.ceil(entries.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const start = (current - 1) * size;
  return {
    items: entries.slice(start, start + size),
    page: current,
    totalPages,
    total: entries.length,
  };
}
