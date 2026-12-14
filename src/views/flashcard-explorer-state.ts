/**
 * Estado puro del Listado de tarjetas: orden por columna y selección múltiple.
 * Vive fuera de `desktop.ts` para poder probarlo sin DOM.
 */
import type { Flashcard } from "../types";
import { flashcardStateBucket } from "./flashcard-filters";
import { parseIsoMs } from "./flashcards-manager";

export type FlashcardExplorerColumnId =
  | "card"
  | "page"
  | "type"
  | "state"
  | "due"
  | "last"
  | "created";

export interface FlashcardExplorerSortState {
  column: FlashcardExplorerColumnId;
  direction: "asc" | "desc";
}

/** Clic en una cabecera: misma columna alterna; otra columna reinicia en asc. */
export function nextFlashcardExplorerSort(
  current: FlashcardExplorerSortState,
  column: FlashcardExplorerColumnId
): FlashcardExplorerSortState {
  return {
    column,
    direction:
      current.column === column && current.direction === "asc" ? "desc" : "asc",
  };
}

/** Valor comparable de una tarjeta para la columna indicada. */
export function flashcardExplorerSortValue(
  card: Flashcard,
  column: FlashcardExplorerColumnId,
  previewText?: (card: Flashcard) => string
): number | string {
  switch (column) {
    case "card":
      return (previewText ? previewText(card) : card.searchText ?? card.pageTitle)
        .toLocaleLowerCase();
    case "page":
      return card.pageTitle.toLocaleLowerCase();
    case "type":
      return card.cardType;
    case "state":
      return ["learning", "new", "young", "mature", "suspended"].indexOf(
        flashcardStateBucket(card)
      );
    case "due":
      return card.dueMs ?? (card.dueDate ? parseIsoMs(card.dueDate) : Number.POSITIVE_INFINITY);
    case "last":
      return card.lastReviewedMs
        ?? (card.fsrs.lastReviewDate ? parseIsoMs(card.fsrs.lastReviewDate) : Number.POSITIVE_INFINITY);
    case "created": {
      const time = card.createdAt ? parseIsoMs(card.createdAt) : Number.NaN;
      return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
    }
  }
}

/** Orden actual, estable ante empates por nota e id. */
export function compareFlashcardExplorerCards(
  left: Flashcard,
  right: Flashcard,
  sort: FlashcardExplorerSortState,
  previewText?: (card: Flashcard) => string
): number {
  const leftValue = flashcardExplorerSortValue(left, sort.column, previewText);
  const rightValue = flashcardExplorerSortValue(right, sort.column, previewText);
  const compare =
    typeof leftValue === "number" && typeof rightValue === "number"
      ? leftValue - rightValue
      : String(leftValue).localeCompare(String(rightValue));
  const tie =
    compare ||
    left.pageTitle.localeCompare(right.pageTitle) ||
    left.id.localeCompare(right.id);
  return sort.direction === "desc" ? -tie : tie;
}

/** Copia ordenada (no muta la lista de entrada). */
export function sortFlashcardExplorerCards(
  cards: readonly Flashcard[],
  sort: FlashcardExplorerSortState,
  previewText?: (card: Flashcard) => string
): Flashcard[] {
  return [...cards].sort((left, right) =>
    compareFlashcardExplorerCards(left, right, sort, previewText)
  );
}

export interface FlashcardExplorerSelection {
  ids: ReadonlySet<string>;
  anchor: string | null;
}

export interface SelectionModifiers {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

/**
 * Clic simple: solo esa tarjeta. Ctrl/Cmd: alterna. Shift: rango desde el
 * ancla dentro del orden visible. Devuelve una selección nueva.
 */
export function updateFlashcardExplorerSelection(
  selection: FlashcardExplorerSelection,
  visibleIds: readonly string[],
  cardId: string,
  modifiers: SelectionModifiers
): FlashcardExplorerSelection {
  if (modifiers.shiftKey && selection.anchor) {
    const from = visibleIds.indexOf(selection.anchor);
    const to = visibleIds.indexOf(cardId);
    if (from >= 0 && to >= 0) {
      return {
        ids: new Set(visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1)),
        anchor: selection.anchor,
      };
    }
  }
  if (modifiers.ctrlKey || modifiers.metaKey) {
    const ids = new Set(selection.ids);
    if (ids.has(cardId)) ids.delete(cardId);
    else ids.add(cardId);
    return { ids, anchor: cardId };
  }
  return { ids: new Set([cardId]), anchor: cardId };
}

export interface FlashcardExplorerColumn {
  id: FlashcardExplorerColumnId;
  label: string;
  minWidth: number;
  defaultWidth: number;
}

/** Columnas de la tabla del Listado, en orden. */
export const FLASHCARD_EXPLORER_COLUMNS: readonly FlashcardExplorerColumn[] = [
  { id: "card", label: "Tarjeta", minWidth: 120, defaultWidth: 260 },
  { id: "page", label: "Nota", minWidth: 80, defaultWidth: 120 },
  { id: "type", label: "Tipo", minWidth: 60, defaultWidth: 70 },
  { id: "state", label: "Estado", minWidth: 80, defaultWidth: 96 },
  { id: "due", label: "Próximo repaso", minWidth: 90, defaultWidth: 116 },
  { id: "last", label: "Último repaso", minWidth: 90, defaultWidth: 116 },
  { id: "created", label: "Creada", minWidth: 90, defaultWidth: 100 },
];

export const FLASHCARD_EXPLORER_MAX_COLUMN_WIDTH = 600;

/** Acota el ancho de una columna a su mínimo y al máximo global. */
export function clampFlashcardExplorerColumnWidth(
  id: FlashcardExplorerColumnId,
  width: number
): number {
  const column = FLASHCARD_EXPLORER_COLUMNS.find((entry) => entry.id === id);
  const min = column?.minWidth ?? 60;
  const bounded = Number.isFinite(width) ? Math.round(width) : min;
  return Math.max(min, Math.min(FLASHCARD_EXPLORER_MAX_COLUMN_WIDTH, bounded));
}

/** Lee un JSON guardado de anchos: valores inválidos caen al ancho por defecto. */
export function normalizeFlashcardExplorerColumnWidths(
  stored: unknown
): Record<FlashcardExplorerColumnId, number> {
  const widths = Object.fromEntries(
    FLASHCARD_EXPLORER_COLUMNS.map((column) => [column.id, column.defaultWidth])
  ) as Record<FlashcardExplorerColumnId, number>;
  if (!stored || typeof stored !== "object") return widths;
  for (const column of FLASHCARD_EXPLORER_COLUMNS) {
    const value = (stored as Record<string, unknown>)[column.id];
    if (typeof value === "number") widths[column.id] = clampFlashcardExplorerColumnWidth(column.id, value);
  }
  return widths;
}

export const FLASHCARD_EXPLORER_SORT_STORAGE_KEY = "sinnotas-flashcard-explorer-sort";
export const FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY =
  "sinnotas-flashcard-explorer-sort-direction";

export interface FlashcardExplorerStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Lee el orden guardado. Migra las claves del selector retirado
 * (`due-date`, `last-reviewed`, `created-at`) y cae a próximo repaso asc.
 */
export function readFlashcardExplorerSort(
  storage: FlashcardExplorerStorage
): FlashcardExplorerSortState {
  try {
    const raw = storage.getItem(FLASHCARD_EXPLORER_SORT_STORAGE_KEY);
    const migrated =
      raw === "due-date" ? "due" : raw === "last-reviewed" ? "last" : raw === "created-at" ? "created" : raw;
    const column = FLASHCARD_EXPLORER_COLUMNS.some((entry) => entry.id === migrated)
      ? (migrated as FlashcardExplorerColumnId)
      : "due";
    const direction =
      storage.getItem(FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY) === "desc" ? "desc" : "asc";
    return { column, direction };
  } catch {
    // Almacenamiento bloqueado: orden por defecto.
    return { column: "due", direction: "asc" };
  }
}

/** Guarda columna y dirección; un almacenamiento bloqueado no rompe la sesión. */
export function persistFlashcardExplorerSort(
  storage: FlashcardExplorerStorage,
  sort: FlashcardExplorerSortState
): void {
  try {
    storage.setItem(FLASHCARD_EXPLORER_SORT_STORAGE_KEY, sort.column);
    storage.setItem(FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY, sort.direction);
  } catch {
    // La sesión mantiene el orden.
  }
}
