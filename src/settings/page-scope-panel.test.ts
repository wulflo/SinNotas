// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import { FLASHCARD_INCLUDED_PAGES_KEY, FLASHCARD_PAGE_SCOPE_KEY } from "../store/flashcard-page-scope";
import { configurePageScopePanel, pageInGlobalScope, renderPageScopeList } from "./page-scope-panel";

const pages = (): PageData[] =>
  Array.from({ length: 25 }, (_value, index) => ({
    id: `p${index}`,
    title: `Nota ${String(index + 1).padStart(2, "0")}`,
    path: "",
    blocks: [],
  } as PageData));

const manager = {
  setExcludedPages: vi.fn(),
  setIncludedPages: vi.fn(),
};

const host = {
  getPages: () => pages(),
  getManager: () => manager,
  isFlashcardsView: () => false,
  startFlashcardsSession: vi.fn(),
};

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = `
    <select id="flashcard-page-scope">
      <option value="all">Todas</option>
      <option value="whitelist">Lista blanca</option>
      <option value="blacklist">Lista negra</option>
    </select>
    <input id="flashcard-page-scope-search" type="search" />
    <div id="flashcard-page-scope-list"></div>
    <span id="flashcard-page-scope-info"></span>
    <button id="flashcard-page-scope-prev" disabled></button>
    <button id="flashcard-page-scope-next"></button>
  `;
  configurePageScopePanel(host as unknown as Parameters<typeof configurePageScopePanel>[0]);
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("filtro global de notas", () => {
  it("pagina la lista de 20 en 20", () => {
    expect(document.querySelectorAll(".flashcard-page-scope-row")).toHaveLength(20);
    expect(document.getElementById("flashcard-page-scope-info")?.textContent).toBe("1 de 2");
    document.getElementById("flashcard-page-scope-next")?.click();
    expect(document.querySelectorAll(".flashcard-page-scope-row")).toHaveLength(5);
    expect(document.getElementById("flashcard-page-scope-info")?.textContent).toBe("2 de 2");
    document.getElementById("flashcard-page-scope-prev")?.click();
  });

  it("busca notas por título", () => {
    const search = document.getElementById("flashcard-page-scope-search") as HTMLInputElement;
    search.value = "nota 25";
    search.dispatchEvent(new Event("input"));
    expect(document.querySelectorAll(".flashcard-page-scope-row")).toHaveLength(1);
    search.value = "";
    search.dispatchEvent(new Event("input"));
  });

  it("marca una nota en la lista blanca y la aplica al gestor", () => {
    const row = document.querySelector<HTMLElement>(".flashcard-page-scope-row")!;
    const box = row.querySelector<HTMLInputElement>("input")!;
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(FLASHCARD_INCLUDED_PAGES_KEY)).toContain("Nota 01");

    const scope = document.getElementById("flashcard-page-scope") as HTMLSelectElement;
    scope.value = "whitelist";
    scope.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(FLASHCARD_PAGE_SCOPE_KEY)).toBe("whitelist");
    expect(manager.setIncludedPages).toHaveBeenCalledWith(["Nota 01"]);
    expect(pageInGlobalScope("Nota 01")).toBe(true);
    expect(pageInGlobalScope("Otra nota")).toBe(false);
  });

  it("re-renderiza la lista con el ámbito actual", () => {
    renderPageScopeList();
    expect(document.querySelectorAll(".flashcard-page-scope-row").length).toBeGreaterThan(0);
  });
});
