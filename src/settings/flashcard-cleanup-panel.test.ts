// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { defaultFSRSParams } from "../editor/fsrs";
import { configureFlashcardScopePicker } from "../views/flashcard-scope-picker";
import type { PageData } from "../types";
import {
  configureFlashcardCleanupPanel,
  type FlashcardCleanupPanelHost,
} from "./flashcard-cleanup-panel";

const page = { id: "p1", title: "Nota", path: "", blocks: [] } as PageData;

const manager = {
  getAllCards: vi.fn((): unknown[] => []),
  getFSRSParameters: vi.fn(() => defaultFSRSParams),
  scanVault: vi.fn(),
};

const cleanupHost = {
  getPages: vi.fn((): PageData[] => [page]),
  getManager: vi.fn(() => manager),
  getCurrentPage: vi.fn(() => page),
  setCurrentPage: vi.fn(),
  savePage: vi.fn(async () => {}),
  renderEditor: vi.fn(),
  renderSidebar: vi.fn(),
  renderFlashcardExplorer: vi.fn(),
  isExplorerActive: vi.fn(() => false),
  isFlashcardsView: vi.fn(() => false),
  startFlashcardsSession: vi.fn(),
  clearDueRecheck: vi.fn(),
  invalidateChasquiIndex: vi.fn(),
  invalidateLoader: vi.fn(),
  purgeCards: vi.fn(),
  pageDeckFSRSSettings: vi.fn(() => defaultFSRSParams),
  getReviewOrder: vi.fn(() => "new-first" as const),
  confirmAction: vi.fn(async () => true),
  showToast: vi.fn(),
};

const pickerIds = (prefix: string): string => `
  <div id="${prefix}-picker-list"></div>
  <input id="${prefix}-search" />
  <div id="${prefix}-pagination"></div>
  <button id="${prefix}-prev"></button>
  <button id="${prefix}-next"></button>
  <span id="${prefix}-page-info"></span>
  <span id="${prefix}-selection-status"></span>
`;

beforeAll(() => {
  document.body.innerHTML = `
    <select id="fsrs-clear-target">
      <option value="all">Todas</option>
      <option value="one">Una</option>
    </select>
    <div id="fsrs-clear-card-row" hidden></div>
    ${pickerIds("fsrs-clear")}
    <button id="btn-clear-fsrs-properties"></button>
    <p id="fsrs-clear-status"></p>

    <select id="flashcard-clear-target">
      <option value="all">Todas</option>
      <option value="selected">Seleccionadas</option>
    </select>
    <div id="flashcard-clear-picker-row" hidden></div>
    ${pickerIds("flashcard-clear")}
    <button id="btn-clear-all-flashcards"></button>
    <p id="clear-all-flashcards-status"></p>
  `;
  configureFlashcardScopePicker({
    getPagesWithCards: () => [],
    getCardCountForPage: () => 0,
    isCacheFresh: () => true,
    isLoading: () => false,
    requestScan: vi.fn(),
  });
  configureFlashcardCleanupPanel(cleanupHost as unknown as FlashcardCleanupPanelHost);
});

describe("borrado FSRS y de marcadores", () => {
  it("muestra el selector de tarjetas al elegir «una tarjeta»", () => {
    const target = document.getElementById("fsrs-clear-target") as HTMLSelectElement;
    target.value = "one";
    target.dispatchEvent(new Event("change"));
    expect((document.getElementById("fsrs-clear-card-row") as HTMLElement).hidden).toBe(false);
    expect(document.getElementById("fsrs-clear-picker-list")?.textContent).toContain("Sin tarjetas");
  });

  it("avisa si no hay tarjetas en las notas seleccionadas", async () => {
    document.getElementById("btn-clear-fsrs-properties")?.click();
    await vi.waitFor(() =>
      expect(document.getElementById("fsrs-clear-status")?.textContent)
        .toContain("No hay tarjetas detectadas")
    );
  });

  it("pide seleccionar notas antes de quitar marcadores por selección", async () => {
    const target = document.getElementById("flashcard-clear-target") as HTMLSelectElement;
    target.value = "selected";
    target.dispatchEvent(new Event("change"));
    expect((document.getElementById("flashcard-clear-picker-row") as HTMLElement).hidden).toBe(false);
    document.getElementById("btn-clear-all-flashcards")?.click();
    await vi.waitFor(() =>
      expect(document.getElementById("clear-all-flashcards-status")?.textContent)
        .toContain("Selecciona al menos una nota")
    );
    expect(cleanupHost.confirmAction).not.toHaveBeenCalled();
  });
});
