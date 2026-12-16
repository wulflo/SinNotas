// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultFSRSParams } from "../editor/fsrs";
import { FSRS_SETTINGS_KEY } from "../editor/fsrs-settings";
import {
  emptyFlashcardDeckFile,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "../store/flashcard-decks";
import type { FlashcardDeckRepository } from "../store/flashcard-deck-storage";
import type { PageData } from "../types";
import {
  FsrsSettingsController,
  FsrsSheet,
  type FsrsSettingsHost,
  type FsrsSettingsRefs,
  type FsrsSheetElements,
  type FsrsSheetHost,
} from "./fsrs-sheet";

function elements(): FsrsSheetElements {
  const make = <T extends HTMLElement>(tag: string): T => document.createElement(tag) as T;
  const anchorField = make("div");
  anchorField.hidden = false;
  const retention = make<HTMLInputElement>("input");
  retention.type = "range";
  retention.min = "0.7";
  retention.max = "0.97";
  retention.step = "0.01";
  return {
    deckSelect: make<HTMLSelectElement>("select"),
    retention,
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

function settingsRefs(): FsrsSettingsRefs {
  return {
    ...elements(),
    sheet: document.createElement("div"),
    anchor: document.createElement("select"),
    recalcStatus: document.createElement("p"),
    recalcButton: document.createElement("button"),
  };
}

function settingsHost(overrides: Partial<FsrsSettingsHost> = {}): FsrsSettingsHost {
  const refs = settingsRefs();
  const deckA = deck({ pageTitles: ["Nota A"] });
  let file: FlashcardDeckFile = { ...emptyFlashcardDeckFile(), decks: [deckA] };
  return {
    refs,
    vault: { getActiveRootPath: () => "/vault" },
    deckRepository: {
      save: vi.fn(async (_root: string | null, next: FlashcardDeckFile) => next),
    } as unknown as FlashcardDeckRepository,
    manager: { setFSRSParameters: vi.fn(), setDailyLimits: vi.fn() },
    getDeckFile: () => file,
    setDeckFile: (next) => {
      file = next;
    },
    getActiveDeckId: () => deckA.id,
    getActiveDeck: () => deckA,
    getGlobalSettings: () => defaultFSRSParams,
    setGlobalSettings: vi.fn(),
    isBusy: () => false,
    translate: (text) => text,
    toast: vi.fn(),
    mountSheet: vi.fn(),
    unmountSheet: vi.fn(),
    render: vi.fn(),
    ...overrides,
  };
}

describe("FsrsSettingsController", () => {
  beforeEach(() => localStorage.clear());

  it("abre la hoja: pinta los mazos y monta la sección", () => {
    const options = settingsHost();
    new FsrsSettingsController(options).open();
    expect(options.mountSheet).toHaveBeenCalledWith(options.refs.sheet, "Retención", "retention");
    expect([...options.refs.deckSelect.options].map((option) => option.textContent)).toEqual([
      "Todas las notas (mazo Todos)",
      "Mazo A",
    ]);
    expect(options.refs.deckSelect.value).toBe("deck-a");
    expect(options.refs.status.textContent).toBe("");
    expect(options.refs.recalcStatus.textContent).toBe("");
  });

  it("no abre mientras la app está ocupada", () => {
    const options = settingsHost({ isBusy: () => true });
    new FsrsSettingsController(options).open();
    expect(options.mountSheet).not.toHaveBeenCalled();
  });

  it("cierra la sección de la hoja", () => {
    const options = settingsHost();
    new FsrsSettingsController(options).close();
    expect(options.unmountSheet).toHaveBeenCalledWith(options.refs.sheet);
  });

  it("guarda los ajustes del mazo elegido y actualiza el motor", async () => {
    const options = settingsHost();
    const controller = new FsrsSettingsController(options);
    controller.open();
    options.refs.retention.value = "0.85";
    await controller.save();
    expect(options.deckRepository.save).toHaveBeenCalledWith(
      "/vault",
      expect.objectContaining({
        decks: [
          expect.objectContaining({
            id: "deck-a",
            fsrs: expect.objectContaining({ requestRetention: 0.85 }),
          }),
        ],
      })
    );
    expect(options.manager.setFSRSParameters).toHaveBeenCalledWith(
      expect.objectContaining({ requestRetention: 0.85 })
    );
    expect(options.manager.setDailyLimits).toHaveBeenCalled();
    expect(options.refs.status.textContent).toBe("Configuración FSRS guardada.");
    expect(options.render).toHaveBeenCalled();
  });

  it("sin mazo guarda los ajustes globales y los persiste", async () => {
    const options = settingsHost({ getActiveDeckId: () => null });
    const controller = new FsrsSettingsController(options);
    controller.open();
    options.refs.retention.value = "0.8";
    await controller.save();
    expect(options.setGlobalSettings).toHaveBeenCalledWith(
      expect.objectContaining({ requestRetention: 0.8 })
    );
    expect(options.manager.setFSRSParameters).toHaveBeenCalledWith(
      expect.objectContaining({ requestRetention: 0.8 })
    );
    expect(options.deckRepository.save).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(FSRS_SETTINGS_KEY) ?? "null")).toMatchObject({
      requestRetention: 0.8,
    });
  });

  it("avisa de parámetros inválidos sin guardar", async () => {
    const options = settingsHost();
    const controller = new FsrsSettingsController(options);
    controller.open();
    options.refs.weights.value = "1, 2, 3";
    await controller.save();
    expect(options.refs.status.textContent).toContain("Revisa los pasos");
    expect(options.deckRepository.save).not.toHaveBeenCalled();
    expect(options.render).not.toHaveBeenCalled();
  });

  it("resuelve los ajustes FSRS de una nota por su mazo", () => {
    const deckA = deck({
      pageTitles: ["Nota A"],
      fsrs: { ...defaultFSRSParams, requestRetention: 0.8 },
    });
    const options = settingsHost({
      getDeckFile: () => ({ ...emptyFlashcardDeckFile(), decks: [deckA] }),
    });
    const controller = new FsrsSettingsController(options);
    const page = { id: "p-1", title: "Nota A" } as PageData;
    expect(controller.pageDeckSettings(page)?.requestRetention).toBe(0.8);
    expect(controller.pageDeckSettings({ id: "p-2", title: "Otra" } as PageData)).toBeUndefined();
  });
});
