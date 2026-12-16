// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import type { FlashcardsManager } from "../views/flashcards-manager";

const STORAGE_KEY = "sinnotas-flashcard-pages";

const page = (title: string): PageData => ({ id: title, title, path: `${title}.md`, blocks: [] });

// El estado del módulo se inicializa al importarlo: cada test lo carga limpio.
async function load() {
  return import("./flashcard-decks-panel");
}

function buildDom(): void {
  document.body.innerHTML = `
    <div id="flashcard-pages-container"></div>
    <div id="flashcard-pages-list"></div>
    <button id="btn-flashcard-pages-select-all"></button>
    <button id="btn-flashcard-pages-select-none"></button>
    <button id="btn-flashcard-pages-save"></button>
    <span id="flashcard-pages-status"></span>
    <input id="flashcard-pages-search" />
    <select id="flashcard-pages-sort">
      <option value="title-asc">A-Z</option>
      <option value="title-desc">Z-A</option>
      <option value="created-desc">Recientes</option>
      <option value="created-asc">Antiguas</option>
    </select>
    <select id="flashcard-active-deck"></select>
    <select id="flashcard-deck-switcher"></select>
    <div id="flashcard-decks-grid"></div>
    <button id="btn-flashcard-deck-new"></button>
    <button id="btn-flashcard-deck-edit-active"></button>
    <button id="btn-flashcard-deck-delete-active"></button>
    <button id="btn-flashcard-deck-cancel"></button>
    <div id="flashcard-deck-editor"></div>
    <h2 id="flashcard-deck-editor-title"></h2>
    <p id="flashcard-deck-editor-help"></p>
    <p id="flashcard-deck-editor-empty"></p>
    <input id="flashcard-deck-name" />
    <input type="checkbox" id="flashcard-deck-activate-on-save" />
  `;
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  buildDom();
});

describe("panel de mazos", () => {
  it("filtra las páginas que aportan tarjetas según el filtro guardado", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["Nota A"]));
    const { flashcardScanPages } = await load();
    const pages = [page("Nota A"), page("Nota B")];
    expect(flashcardScanPages(pages).map((item) => item.title)).toEqual(["Nota A"]);
  });

  it("sin filtro deja pasar todas las páginas", async () => {
    const { flashcardScanPages } = await load();
    const pages = [page("Nota A"), page("Nota B")];
    expect(flashcardScanPages(pages)).toHaveLength(2);
  });

  it("al configurarse aplica el filtro al gestor y migra el selector de mazo", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["Nota A"]));
    const { configureFlashcardDecksPanel } = await load();
    const manager = { setPageFilter: vi.fn() } as unknown as FlashcardsManager;

    configureFlashcardDecksPanel({
      getManager: () => manager,
    } as unknown as Parameters<typeof configureFlashcardDecksPanel>[0]);

    expect(manager.setPageFilter).toHaveBeenCalledWith(["Nota A"]);
  });

  it("al renombrar una nota traslada su título en el filtro", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["Vieja"]));
    const { configureFlashcardDecksPanel, getFlashcardPageFilter, renameFlashcardPageReferences } = await load();
    const manager = { setPageFilter: vi.fn() } as unknown as FlashcardsManager;
    configureFlashcardDecksPanel({ getManager: () => manager } as unknown as Parameters<typeof configureFlashcardDecksPanel>[0]);

    renameFlashcardPageReferences("Vieja", "Nueva");

    expect(getFlashcardPageFilter()).toEqual(["Nueva"]);
    expect(manager.setPageFilter).toHaveBeenCalledWith(["Nueva"]);
  });
});
