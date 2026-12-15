// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { FlashcardDeck } from "../store/flashcard-decks";
import type { FlashcardPageStats } from "../views/flashcards-manager";
import { createDeckCard, deckStatsLabel } from "./decks-view";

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
