// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { defaultFSRSParams } from "../editor/fsrs";
import type { FlashcardDeck } from "../store/flashcard-decks";
import { FsrsSheet, type FsrsSheetElements, type FsrsSheetHost } from "./fsrs-sheet";

function elements(): FsrsSheetElements {
  const make = <T extends HTMLElement>(tag: string): T => document.createElement(tag) as T;
  const anchorField = make("div");
  anchorField.hidden = false;
  return {
    deckSelect: make<HTMLSelectElement>("select"),
    retention: make<HTMLInputElement>("input"),
    retentionValue: make<HTMLOutputElement>("output"),
    maximumInterval: make<HTMLInputElement>("input"),
    learningSteps: make<HTMLInputElement>("input"),
    relearningSteps: make<HTMLInputElement>("input"),
    weights: make<HTMLTextAreaElement>("textarea"),
    status: make("span"),
    anchorField,
    recalcAction: make<HTMLSelectElement>("select"),
  };
}

function deck(overrides: Partial<FlashcardDeck> = {}): FlashcardDeck {
  return {
    id: "deck-a",
    name: "Mazo A",
    pageTitles: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  } as FlashcardDeck;
}

function host(overrides: Partial<FsrsSheetHost> = {}): FsrsSheetHost {
  return {
    getDecks: () => [deck({ id: "deck-b", name: "Mazo B" }), deck()],
    getActiveDeckId: () => "deck-b",
    getGlobalSettings: () => defaultFSRSParams,
    getSelectedDeck: () => null,
    save: vi.fn(),
    ...overrides,
  };
}

describe("FsrsSheet", () => {
  it("rellena el selector de mazos y los campos", () => {
    const refs = elements();
    new FsrsSheet(refs, host()).render();
    expect([...refs.deckSelect.options].map((option) => option.textContent)).toEqual([
      "Todas las notas (mazo Todos)",
      "Mazo A",
      "Mazo B",
    ]);
    expect(refs.deckSelect.value).toBe("deck-b");
    expect(refs.retention.value).toBe(String(defaultFSRSParams.requestRetention));
    expect(refs.retentionValue.value).toContain("%");
    expect(refs.weights.value.split(",")).toHaveLength(34);
  });

  it("muestra el ancla solo al reprogramar", () => {
    const refs = elements();
    const sheet = new FsrsSheet(refs, host());
    refs.recalcAction.innerHTML = '<option value="reset">reset</option><option value="reschedule">reschedule</option>';
    refs.recalcAction.value = "reschedule";
    sheet.updateRecalcControls();
    expect(refs.anchorField.hidden).toBe(false);
    refs.recalcAction.value = "reset";
    sheet.updateRecalcControls();
    expect(refs.anchorField.hidden).toBe(true);
  });

  it("restaurar escribe los valores por defecto y guarda", () => {
    const refs = elements();
    const options = host();
    new FsrsSheet(refs, options).restoreDefaults();
    expect(refs.retention.value).toBe(String(defaultFSRSParams.requestRetention));
    expect(options.save).toHaveBeenCalledWith(true);
  });
});
