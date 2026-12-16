// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { FlashcardDeck } from "../store/flashcard-decks";
import type { FlashcardPageStats } from "../views/flashcards-manager";
import {
  appendDeckRow,
  applyAllNotesSelection,
  applyDeckSelection,
  createDeckCard,
  deckStatsLabel,
  notesDraftAllSelected,
  notesDraftFromDeck,
  renderDecksList,
  validateDeckEditorName,
  type DeckRowHost,
  updateDeckIndicators,
} from "./decks-view";
import type { DeckNode } from "../views/flashcard-decks";

const stats = (total: number, due: number): FlashcardPageStats => ({ total, due, new: 0 });

function deck(overrides: Partial<FlashcardDeck> = {}): FlashcardDeck {
  return {
    id: "deck-1",
    name: "Vocabulario",
    pages: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  } as FlashcardDeck;
}

describe("deckStatsLabel", () => {
  it("distingue sin tarjetas, singular y plural", () => {
    expect(deckStatsLabel(stats(0, 0))).toBe("Sin tarjetas");
    expect(deckStatsLabel(stats(1, 1))).toBe("1 tarjeta · 1 pendiente");
    expect(deckStatsLabel(stats(12, 3))).toBe("12 tarjetas · 3 pendientes");
  });
});

describe("createDeckCard", () => {
  it("el mazo «Todos» no lleva acciones", () => {
    const card = createDeckCard({ deck: null, stats: stats(4, 2), active: false, pendingDeleteId: null });
    expect(card.querySelector(".mobile-deck-card-title")?.textContent).toBe("Todos");
    expect(card.querySelector(".mobile-deck-card-actions")).toBeNull();
    expect(card.querySelector(".mobile-deck-card-main")?.getAttribute("aria-label")).toContain("Activar");
  });

  it("marca el activo y ofrece editar/eliminar", () => {
    const card = createDeckCard({ deck: deck(), stats: stats(4, 2), active: true, pendingDeleteId: null });
    expect(card.classList.contains("is-active")).toBe(true);
    expect(card.querySelector(".mobile-deck-card-badge")?.textContent).toBe("ACTIVO");
    expect(card.querySelector(".mobile-deck-card-main")?.getAttribute("aria-label")).toContain("mazo activo");
    const actions = [...card.querySelectorAll<HTMLButtonElement>(".mobile-deck-card-action")];
    expect(actions.map((button) => button.dataset.deckAction)).toEqual(["edit", "delete"]);
    expect(actions[1].textContent).toBe("Eliminar");
  });

  it("pide confirmación si el mazo está pendiente de borrar", () => {
    const card = createDeckCard({ deck: deck({ id: "deck-9" }), stats: stats(1, 0), active: false, pendingDeleteId: "deck-9" });
    expect(card.querySelector(".mobile-deck-card-action.is-danger")?.textContent).toBe("Confirmar");
  });
});

describe("appendDeckRow", () => {
  function node(overrides: Partial<DeckNode> = {}): DeckNode {
    return {
      id: "n-1",
      name: "Vocabulario",
      path: ["Vocabulario"],
      pageTitles: ["Nota A", "Nota B"],
      cardCount: 4,
      totalCardCount: 4,
      totalPageCount: 2,
      children: [],
      ...overrides,
    };
  }

  function host(overrides: Partial<DeckRowHost> = {}): DeckRowHost & { list: HTMLElement } {
    const list = document.createElement("div");
    document.body.appendChild(list);
    return {
      list,
      getNotesList: () => list,
      isCollapsed: () => false,
      toggleCollapsed: vi.fn(),
      isDraftSelected: () => false,
      setDeckSelected: vi.fn(),
      rerender: vi.fn(),
      translate: (text: string) => text,
      ...overrides,
    };
  }

  it("pinta la fila con contador y checkbox de tres estados", () => {
    const options = host({ isDraftSelected: () => true });
    appendDeckRow(node(), 1, true, options);
    const row = options.list.querySelector(".mobile-deck-row") as HTMLElement;
    expect(row.classList.contains("is-search-match")).toBe(true);
    expect(row.getAttribute("aria-level")).toBe("2");
    expect(row.querySelector(".mobile-deck-count")?.textContent).toContain("4 tarjetas · 2 notas");
    const checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(checkbox?.checked).toBe(true);
    expect(checkbox?.indeterminate).toBe(false);
  });

  it("el toggle pliega/expande y el checkbox selecciona", () => {
    const options = host({ isCollapsed: () => true });
    appendDeckRow(node({ children: [node({ id: "n-2", path: ["Vocabulario", "Sub"] })] }), 0, false, options);
    const row = options.list.querySelector(".mobile-deck-row") as HTMLElement;
    const toggle = row.querySelector<HTMLButtonElement>(".mobile-deck-toggle");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    toggle?.click();
    expect(options.toggleCollapsed).toHaveBeenCalledWith("n-1");
    expect(options.rerender).toHaveBeenCalled();
    const checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (checkbox) {
      checkbox.checked = true;
      checkbox.dispatchEvent(new Event("change"));
    }
    expect(options.setDeckSelected).toHaveBeenCalledWith(expect.objectContaining({ id: "n-1" }), true);
  });
});

describe("selección de notas", () => {
  const deckNode = (overrides: Partial<DeckNode> = {}): DeckNode => ({
    id: "n-1",
    name: "Vocabulario",
    path: ["Vocabulario"],
    pageTitles: ["A"],
    cardCount: 1,
    totalCardCount: 1,
    totalPageCount: 1,
    children: [],
    ...overrides,
  });

  it("marca todas las notas indicadas", () => {
    const draft = new Map<string, boolean>();
    applyAllNotesSelection(draft, ["A", "B"], true);
    expect([...draft]).toEqual([["A", true], ["B", true]]);
  });

  it("marca el mazo y sus notas hijas", () => {
    const draft = new Map<string, boolean>();
    applyDeckSelection(
      draft,
      deckNode({ pageTitles: ["A"], children: [deckNode({ id: "n-2", pageTitles: ["B"], path: ["Vocabulario", "Sub"] })] }),
      false
    );
    expect(draft.get("A")).toBe(false);
    expect(draft.get("B")).toBe(false);
  });
});

describe("updateDeckIndicators", () => {
  it("muestra el mazo activo y la insignia", () => {
    const chip = document.createElement("div");
    chip.className = "mobile-deck-chip";
    const name = document.createElement("span");
    const badge = document.createElement("span");
    chip.append(name, badge);
    document.body.appendChild(chip);
    updateDeckIndicators({ name, badge }, "Vocabulario", 3);
    expect(name.textContent).toBe("Vocabulario");
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe("3");
    expect(chip.getAttribute("aria-label")).toContain("Vocabulario");
    updateDeckIndicators({ name, badge }, null, 0);
    expect(name.textContent).toBe("Todos");
    expect(badge.hidden).toBe(true);
  });
});

describe("renderDecksList", () => {
  const emptyStats = { total: 0, due: 0, new: 0 };

  it("pinta «Todos» y los mazos ordenados por nombre", () => {
    const container = document.createElement("div");
    const createCard = vi.fn((target: FlashcardDeck | null, _stats: unknown, active: boolean) => {
      const element = document.createElement("div");
      element.textContent = (target?.name ?? "Todos") + (active ? "!" : "");
      return element;
    });
    renderDecksList({
      container,
      decks: [deck({ id: "b", name: "B" }), deck({ id: "a", name: "A" })],
      activeDeckId: "a",
      statsByPage: new Map(),
      availableTitles: [],
      createCard,
      allStats: () => emptyStats,
      deckStats: () => emptyStats,
      translate: (text) => text,
    });
    expect([...container.children].map((child) => child.textContent)).toEqual([
      "Todos",
      "A!",
      "B",
    ]);
    expect(createCard).toHaveBeenCalledTimes(3);
  });

  it("avisa cuando no hay mazos personalizados", () => {
    const container = document.createElement("div");
    renderDecksList({
      container,
      decks: [],
      activeDeckId: null,
      statsByPage: new Map(),
      availableTitles: [],
      createCard: () => document.createElement("div"),
      allStats: () => emptyStats,
      deckStats: () => emptyStats,
      translate: (text) => text,
    });
    expect(container.querySelector(".mobile-notes-empty")?.textContent).toContain(
      "Todavía no hay mazos"
    );
  });
});

describe("validateDeckEditorName", () => {
  const decks = [deck({ id: "d1", name: "Vocabulario" })];

  it("oculta el error de un mazo nuevo aún sin nombre", () => {
    expect(
      validateDeckEditorName({ value: "", decks, isNew: true, touched: false })
    ).toMatchObject({ error: expect.any(String), showError: false });
  });

  it("muestra el error de nombre duplicado", () => {
    const result = validateDeckEditorName({ value: "vocabulario", decks, isNew: true, touched: true });
    expect(result.error).toBeTruthy();
    expect(result.showError).toBe(true);
  });

  it("no marca duplicado el propio mazo editado", () => {
    expect(
      validateDeckEditorName({ value: "Vocabulario", decks, editingId: "d1", isNew: false, touched: true })
        .error
    ).toBeNull();
  });
});

describe("borradores de selección de notas", () => {
  it("marca las notas del mazo sin distinguir mayúsculas", () => {
    const draft = notesDraftFromDeck(["Nota A"], ["nota a", "Nota B"]);
    expect(draft.get("nota a")).toBe(true);
    expect(draft.get("Nota B")).toBe(false);
  });

  it("el borrador nuevo selecciona todo", () => {
    const draft = notesDraftAllSelected(["A", "B"]);
    expect([...draft.values()]).toEqual([true, true]);
  });
});
