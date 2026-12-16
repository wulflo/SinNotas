/**
 * Filtro global de notas de Ajustes → Flashcards: ámbito (todas, lista
 * blanca o lista negra), lista paginada de notas y persistencia.
 *
 * Se extrajo de `desktop.ts` con un `Host` para la bóveda y el gestor de
 * flashcards.
 */
import { settingsElement } from "./settings-dom";
import type { PageData } from "../types";
import {
  readPageScopeSettings,
  writePageScopeSettings,
  type FlashcardPageScope,
  type FlashcardPageScopeSettings,
} from "../store/flashcard-page-scope";
import type { FlashcardsManager } from "../views/flashcards-manager";

export interface PageScopePanelHost {
  getPages(): PageData[];
  getManager(): FlashcardsManager;
  isFlashcardsView(): boolean;
  startFlashcardsSession(): void;
}

let host: PageScopePanelHost | null = null;

function getHost(): PageScopePanelHost {
  if (!host) throw new Error("page-scope-panel: falta configurePageScopePanel()");
  return host;
}

/**
 * Filtro global de notas: lista blanca/negra y ámbito. La lista se pinta
 * paginada (20 por página) para bóvedas de miles de notas, igual que el
 * selector de mazos.
 */
const PAGE_SCOPE_PER_PAGE = 20;
let pageScopeIncluded = new Set<string>();
let pageScopeExcluded = new Set<string>();
let pageScopeIncludedLower = new Set<string>();
let pageScopeExcludedLower = new Set<string>();
let pageScopeCurrentPage = 1;

let flashcardPageScopeSelect: HTMLSelectElement;
let flashcardPageScopeSearch: HTMLInputElement;
let flashcardPageScopeList: HTMLDivElement;
let flashcardPageScopeInfo: HTMLElement;
let flashcardPageScopePrev: HTMLButtonElement;
let flashcardPageScopeNext: HTMLButtonElement;

function refreshPageScopeLower(): void {
  pageScopeIncludedLower = new Set([...pageScopeIncluded].map((title) => title.toLowerCase()));
  pageScopeExcludedLower = new Set([...pageScopeExcluded].map((title) => title.toLowerCase()));
}

/** ¿La nota pasa el filtro global con el ámbito actual? */
export function pageInGlobalScope(title: string): boolean {
  const key = title.toLowerCase();
  const scope = flashcardPageScopeSelect.value;
  if (scope !== "all" && pageScopeExcludedLower.has(key)) return false;
  if (scope === "whitelist" && !pageScopeIncludedLower.has(key)) return false;
  return true;
}

function currentPageScope(): FlashcardPageScopeSettings {
  return {
    scope:
      flashcardPageScopeSelect.value === "whitelist" ||
      flashcardPageScopeSelect.value === "blacklist"
        ? (flashcardPageScopeSelect.value as FlashcardPageScope)
        : "all",
    included: [...pageScopeIncluded],
    excluded: [...pageScopeExcluded],
  };
}

function applyPageScope(settings: FlashcardPageScopeSettings): void {
  const h = getHost();
  h.getManager().setExcludedPages(settings.scope === "all" ? null : settings.excluded);
  h.getManager().setIncludedPages(settings.scope === "whitelist" ? settings.included : null);
  if (h.isFlashcardsView()) h.startFlashcardsSession();
}

function persistPageScope(): void {
  const settings = currentPageScope();
  writePageScopeSettings(settings);
  applyPageScope(settings);
  renderPageScopeList();
}

export function renderPageScopeList(): void {
  const query = flashcardPageScopeSearch.value.trim().toLowerCase();
  const titles = getHost()
    .getPages()
    .map((page) => page.title)
    .sort((left, right) => left.localeCompare(right, "es", { sensitivity: "base" }))
    .filter((title) => !query || title.toLowerCase().includes(query));
  const totalPages = Math.max(1, Math.ceil(titles.length / PAGE_SCOPE_PER_PAGE));
  pageScopeCurrentPage = Math.min(Math.max(1, pageScopeCurrentPage), totalPages);
  const start = (pageScopeCurrentPage - 1) * PAGE_SCOPE_PER_PAGE;

  flashcardPageScopeList.replaceChildren(
    ...titles.slice(start, start + PAGE_SCOPE_PER_PAGE).map((title) => {
      const row = document.createElement("label");
      row.className = "flashcard-page-scope-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      const key = title.toLowerCase();
      box.checked = pageScopeIncludedLower.has(key);
      box.indeterminate = !box.checked && pageScopeExcludedLower.has(key);
      box.addEventListener("change", () => {
        if (pageScopeIncludedLower.has(key)) {
          pageScopeIncluded.delete(title);
          pageScopeExcluded.add(title);
        } else if (pageScopeExcludedLower.has(key)) {
          pageScopeExcluded.delete(title);
        } else {
          pageScopeIncluded.add(title);
        }
        refreshPageScopeLower();
        persistPageScope();
      });
      const name = document.createElement("span");
      name.textContent = title;
      row.append(box, name);
      return row;
    })
  );
  flashcardPageScopeInfo.textContent = `${pageScopeCurrentPage} de ${totalPages}`;
  flashcardPageScopePrev.disabled = pageScopeCurrentPage <= 1;
  flashcardPageScopeNext.disabled = pageScopeCurrentPage >= totalPages;
}

export function configurePageScopePanel(next: PageScopePanelHost): void {
  host = next;
  flashcardPageScopeSelect = settingsElement("flashcard-page-scope") as HTMLSelectElement;
  flashcardPageScopeSearch = settingsElement("flashcard-page-scope-search") as HTMLInputElement;
  flashcardPageScopeList = settingsElement("flashcard-page-scope-list") as HTMLDivElement;
  flashcardPageScopeInfo = settingsElement("flashcard-page-scope-info") as HTMLElement;
  flashcardPageScopePrev = settingsElement("flashcard-page-scope-prev") as HTMLButtonElement;
  flashcardPageScopeNext = settingsElement("flashcard-page-scope-next") as HTMLButtonElement;

  flashcardPageScopeSelect.addEventListener("change", () => persistPageScope());
  flashcardPageScopeSearch.addEventListener("input", () => {
    pageScopeCurrentPage = 1;
    renderPageScopeList();
  });
  flashcardPageScopePrev.addEventListener("click", () => {
    pageScopeCurrentPage -= 1;
    renderPageScopeList();
  });
  flashcardPageScopeNext.addEventListener("click", () => {
    pageScopeCurrentPage += 1;
    renderPageScopeList();
  });

  const settings = readPageScopeSettings();
  flashcardPageScopeSelect.value = settings.scope;
  pageScopeIncluded = new Set(settings.included);
  pageScopeExcluded = new Set(settings.excluded);
  refreshPageScopeLower();
  applyPageScope(settings);
  renderPageScopeList();
}
