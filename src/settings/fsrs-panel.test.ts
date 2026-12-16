// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultFSRSParams } from "../editor/fsrs";
import { emptyFlashcardDeckFile, type FlashcardDeckFile } from "../store/flashcard-decks";
import type { PageData } from "../types";
import { configureFsrsPanel, renderFSRSSettings, type FsrsPanelHost } from "./fsrs-panel";

const page = { id: "p1", title: "Nota", path: "", blocks: [] } as PageData;

const deck = (): FlashcardDeckFile["decks"][number] => ({
  id: "d1",
  name: "Mazo 1",
  pageTitles: [],
  createdAt: 0,
  updatedAt: 0,
});

let deckFile: FlashcardDeckFile = {
  ...emptyFlashcardDeckFile(),
  decks: [deck()],
};

const manager = {
  setFSRSParameters: vi.fn(),
  setDailyLimits: vi.fn(),
};

const fixture = `
  <select id="flashcard-fsrs-deck-select"></select>
  <p id="flashcard-fsrs-scope-help"></p>
  <input id="flashcard-fsrs-retention" type="range" min="0.70" max="0.97" step="0.01" />
  <output id="flashcard-fsrs-retention-value"></output>
  <button id="btn-simulate-load"></button>
  <div id="load-simulation-result"></div>
  <input id="flashcard-fsrs-maximum-interval" type="number" />
  <input id="flashcard-fsrs-learning-steps" />
  <input id="flashcard-fsrs-relearning-steps" />
  <input id="flashcard-limit-new" type="number" />
  <input id="flashcard-limit-reviews" type="number" />
  <input id="flashcard-leech-threshold" type="number" />
  <select id="flashcard-leech-action">
    <option value="notify">Solo avisar</option>
    <option value="suspend">Suspender</option>
  </select>
  <textarea id="flashcard-fsrs-weights"></textarea>
  <div id="flashcard-fsrs-status"></div>
  <button id="btn-flashcard-fsrs-save"></button>
  <button id="btn-flashcard-fsrs-defaults"></button>
  <select id="flashcard-recalc-action">
    <option value="due-dates">Recalcular vencimientos</option>
    <option value="reschedule">Reprogramar</option>
    <option value="convert">Convertir</option>
    <option value="reset">Restablecer</option>
  </select>
  <div id="flashcard-recalc-anchor-row" hidden>
    <select id="flashcard-recalc-anchor">
      <option value="today">Hoy</option>
      <option value="last-reviewed">Último repaso</option>
    </select>
  </div>
  <p id="flashcard-recalc-help"></p>
  <div id="flashcard-recalc-status"></div>
  <button id="btn-flashcard-recalc"></button>
`;

const host = {
  getDeckFile: () => deckFile,
  setDeckFile: vi.fn((file: FlashcardDeckFile) => {
    deckFile = file;
  }),
  persistDeckFile: vi.fn(async () => true),
  getActiveDeckId: () => "d1",
  getDefaultSettings: () => defaultFSRSParams,
  setDefaultSettings: vi.fn(),
  getManager: () => manager,
  getPages: () => [],
  getCurrentPage: () => page,
  setCurrentPage: vi.fn(),
  isFlashcardsView: () => false,
  renderEditor: vi.fn(),
  renderSidebar: vi.fn(),
  startFlashcardsSession: vi.fn(),
  updateFlashcardUI: vi.fn(),
  clearDueRecheck: vi.fn(),
  purgeCards: vi.fn(),
  pageDeckFSRSSettings: vi.fn(() => defaultFSRSParams),
  getReviewOrder: () => "new-first" as const,
  savePage: vi.fn(async () => {}),
  confirmAction: vi.fn(async () => true),
  showToast: vi.fn(),
};


beforeAll(() => {
  document.body.innerHTML = fixture;
  configureFsrsPanel(host as unknown as FsrsPanelHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  deckFile = { ...emptyFlashcardDeckFile(), decks: [deck()] };
  renderFSRSSettings();
});

describe("subsección FSRS", () => {
  it("pinta los ajustes del mazo activo", () => {
    expect((document.getElementById("flashcard-fsrs-deck-select") as HTMLSelectElement).value).toBe("d1");
    expect((document.getElementById("flashcard-fsrs-retention") as HTMLInputElement).value)
      .toBe(String(defaultFSRSParams.requestRetention));
    expect(document.getElementById("flashcard-fsrs-retention-value")?.textContent)
      .toBe(`${Math.round(defaultFSRSParams.requestRetention * 100)}%`);
    expect(document.getElementById("flashcard-fsrs-scope-help")?.textContent).toContain("Mazo 1");
  });

  it("el deslizador de retención actualiza su porcentaje", () => {
    const retention = document.getElementById("flashcard-fsrs-retention") as HTMLInputElement;
    retention.value = "0.95";
    retention.dispatchEvent(new Event("input"));
    expect(document.getElementById("flashcard-fsrs-retention-value")?.textContent).toBe("95%");
  });

  it("guarda la configuración en el mazo y la aplica al gestor", async () => {
    const retention = document.getElementById("flashcard-fsrs-retention") as HTMLInputElement;
    retention.value = "0.95";
    document.getElementById("btn-flashcard-fsrs-save")?.click();
    await vi.waitFor(() => expect(host.persistDeckFile).toHaveBeenCalled());
    expect(deckFile.decks[0].fsrs?.requestRetention).toBe(0.95);
    expect(manager.setFSRSParameters).toHaveBeenCalledWith(
      expect.objectContaining({ requestRetention: 0.95 })
    );
    expect(document.getElementById("flashcard-fsrs-status")?.textContent).toContain("guardada");
  });

  it("restaura los parámetros predeterminados", async () => {
    const weights = document.getElementById("flashcard-fsrs-weights") as HTMLTextAreaElement;
    weights.value = "1, 2, 3";
    document.getElementById("btn-flashcard-fsrs-defaults")?.click();
    await vi.waitFor(() => expect(host.persistDeckFile).toHaveBeenCalled());
    expect(weights.value).toBe(defaultFSRSParams.w.join(", "));
  });

  it("muestra la ayuda del recálculo según la acción", () => {
    const action = document.getElementById("flashcard-recalc-action") as HTMLSelectElement;
    action.value = "reschedule";
    action.dispatchEvent(new Event("change"));
    expect((document.getElementById("flashcard-recalc-anchor-row") as HTMLElement).hidden).toBe(false);
    expect(document.getElementById("btn-flashcard-recalc")?.textContent).toBe("Reprogramar tarjetas");
  });
});
