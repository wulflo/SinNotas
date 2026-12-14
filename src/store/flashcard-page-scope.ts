/**
 * Filtro global de notas para el repaso: lista blanca, lista negra y ámbito.
 *
 * Se guarda en `localStorage` (preferencia del dispositivo). El mazo activo,
 * si existe, se sigue aplicando por separado.
 */
export type FlashcardPageScope = "all" | "whitelist" | "blacklist";

export const FLASHCARD_PAGE_SCOPE_KEY = "sinnotas-flashcard-page-scope";
export const FLASHCARD_INCLUDED_PAGES_KEY = "sinnotas-flashcard-included-pages";
export const FLASHCARD_EXCLUDED_PAGES_KEY = "sinnotas-flashcard-excluded-pages";
export const FLASHCARD_PAGE_LIST_MAX = 5000;

export interface FlashcardPageScopeSettings {
  scope: FlashcardPageScope;
  /** Lista blanca (solo se usa si `scope === "whitelist"`). */
  included: string[];
  /** Lista negra: se excluye siempre. */
  excluded: string[];
}

/** Una nota por línea; recorta, deduplica y acota. */
export function parsePageList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const title = line.trim();
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(title);
    if (result.length >= FLASHCARD_PAGE_LIST_MAX) break;
  }
  return result;
}

function readList(key: string): string[] {
  try {
    return parsePageList(localStorage.getItem(key));
  } catch {
    return [];
  }
}

export function readPageScopeSettings(): FlashcardPageScopeSettings {
  let scope: FlashcardPageScope = "all";
  try {
    const stored = localStorage.getItem(FLASHCARD_PAGE_SCOPE_KEY);
    if (stored === "whitelist" || stored === "blacklist") scope = stored;
  } catch {
    // Sin localStorage se usa el ámbito por defecto.
  }
  return {
    scope,
    included: readList(FLASHCARD_INCLUDED_PAGES_KEY),
    excluded: readList(FLASHCARD_EXCLUDED_PAGES_KEY),
  };
}

export function writePageScopeSettings(settings: FlashcardPageScopeSettings): void {
  try {
    localStorage.setItem(FLASHCARD_PAGE_SCOPE_KEY, settings.scope);
    localStorage.setItem(FLASHCARD_INCLUDED_PAGES_KEY, settings.included.join("\n"));
    localStorage.setItem(FLASHCARD_EXCLUDED_PAGES_KEY, settings.excluded.join("\n"));
  } catch {
    // Sin localStorage no persiste, pero la sesión funciona.
  }
}
