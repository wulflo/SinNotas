/**
 * Filtro de notas de Flashcards persistido por dispositivo. Compartido por
 * Desktop y Mobile: un array vacío significa «ninguna nota», `null` = todas.
 */
import type { PageData } from "../types";

export const FLASHCARD_PAGES_STORAGE_KEY = "sinnotas-flashcard-pages";

export interface PageFilterStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Lista guardada de notas del filtro; `null` si no hay o es inválida. */
export function readFlashcardPageFilter(storage: PageFilterStorage): string[] | null {
  try {
    const stored = storage.getItem(FLASHCARD_PAGES_STORAGE_KEY);
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    return null;
  }
}

/** Guarda el filtro (o `null` para «todas»); un almacenamiento bloqueado no rompe. */
export function writeFlashcardPageFilter(
  storage: PageFilterStorage,
  filter: string[] | null
): void {
  try {
    storage.setItem(FLASHCARD_PAGES_STORAGE_KEY, JSON.stringify(filter));
  } catch {
    // El filtro sigue activo aunque el WebView no permita persistirlo.
  }
}

/** Páginas que entran al repaso según el filtro activo (`null` = todas). */
export function filterPagesForReview(
  pages: PageData[],
  filter: readonly string[] | null
): PageData[] {
  return filter ? pages.filter((page) => filter.includes(page.title)) : pages;
}
