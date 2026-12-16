// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  configureFlashcardScopePicker,
  createFlashcardScopePicker,
  type FlashcardScopePicker,
  type FlashcardScopePickerHost,
} from "./flashcard-scope-picker";

const host = {
  getPagesWithCards: vi.fn((): string[] => ["Nota A", "Nota B"]),
  getCardCountForPage: vi.fn(() => 2),
  isCacheFresh: vi.fn(() => true),
  isLoading: vi.fn(() => false),
  requestScan: vi.fn(),
};

let picker: FlashcardScopePicker;

beforeAll(() => {
  document.body.innerHTML = `
    <div id="picker-list"></div>
    <input id="picker-search" />
    <div id="picker-pagination"></div>
    <button id="picker-prev"></button>
    <button id="picker-next"></button>
    <span id="picker-info"></span>
    <span id="picker-status"></span>
  `;
  configureFlashcardScopePicker(host as unknown as FlashcardScopePickerHost);
  picker = createFlashcardScopePicker({
    listId: "picker-list",
    searchId: "picker-search",
    paginationId: "picker-pagination",
    prevId: "picker-prev",
    nextId: "picker-next",
    infoId: "picker-info",
    statusId: "picker-status",
    emptyStatus: "Ninguna nota seleccionada.",
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  host.getPagesWithCards.mockReturnValue(["Nota A", "Nota B"]);
  host.isCacheFresh.mockReturnValue(true);
  document.getElementById("picker-search")!.setAttribute("value", "");
});

describe("selector de notas y mazos", () => {
  it("pinta las notas con sus tarjetas y el estado vacío", () => {
    picker.render();
    const rows = document.querySelectorAll(".flashcard-deck-row");
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector(".flashcard-deck-count")?.textContent).toContain("2 tarjetas");
    expect(document.getElementById("picker-status")?.textContent).toBe("Ninguna nota seleccionada.");
  });

  it("marca una nota y cuenta la selección", () => {
    picker.render();
    const box = document.querySelector<HTMLInputElement>(".flashcard-deck-row input")!;
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    expect(picker.selectedTitles.size).toBe(1);
    expect(document.getElementById("picker-status")?.textContent).toBe("1 nota seleccionada");
  });

  it("filtra por texto de búsqueda", () => {
    const search = document.getElementById("picker-search") as HTMLInputElement;
    search.value = "Nota B";
    search.dispatchEvent(new Event("input"));
    expect(document.querySelectorAll(".flashcard-deck-row").length).toBe(1);
    search.value = "";
    search.dispatchEvent(new Event("input"));
  });

  it("muestra «Sin tarjetas» y lanza escaneo solo si la caché no es fresca", () => {
    host.getPagesWithCards.mockReturnValue([]);
    picker.render();
    expect(document.getElementById("picker-list")?.textContent).toContain("Sin tarjetas");
    expect(host.requestScan).not.toHaveBeenCalled();

    host.isCacheFresh.mockReturnValue(false);
    picker.render();
    expect(host.requestScan).toHaveBeenCalled();
    expect(document.getElementById("picker-list")?.textContent).toContain("Escaneando notas");
  });
});
