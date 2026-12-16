// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyFlashcardDeckFile,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "../store/flashcard-decks";
import { FlashcardDeckRepository } from "../store/flashcard-deck-storage";
import type { PageData } from "../types";
import type { FlashcardPageStats } from "../views/flashcards-manager";
import {
  appendDeckRow,
  applyAllNotesSelection,
  applyDeckSelection,
  createDeckCard,
  DeckEditor,
  deckStatsLabel,
  notesDraftAllSelected,
  notesDraftFromDeck,
  renderDecksList,
  validateDeckEditorName,
  type DeckEditorHost,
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

describe("DeckEditor", () => {
  const ROOT = "test-vault";

  function storedDeck(overrides: Partial<FlashcardDeck> = {}): FlashcardDeck {
    return {
      id: "deck-1",
      name: "Vocabulario",
      pageTitles: [],
      createdAt: 1,
      updatedAt: 1,
      ...overrides,
    };
  }

  function deckFileWith(decks: FlashcardDeck[]): FlashcardDeckFile {
    return { ...emptyFlashcardDeckFile(), decks };
  }

  function fixture(overrides: Partial<DeckEditorHost> = {}) {
    const refs = {
      notesSheet: document.createElement("div"),
      notesTitle: document.createElement("h2"),
      deckNameInput: document.createElement("input"),
      deckNameError: document.createElement("p"),
      applyNotesButton: document.createElement("button"),
      notesSearchInput: document.createElement("input"),
    };
    refs.notesSheet.hidden = true;
    document.body.append(refs.notesSheet);

    const deckRepository = new FlashcardDeckRepository();
    let deckFile: FlashcardDeckFile = emptyFlashcardDeckFile();
    let activeDeckId: string | null = null;
    let pendingDeckDeleteId: string | null = null;
    const calls = {
      toast: vi.fn(),
      renderNotesList: vi.fn(),
      openDecks: vi.fn(),
      closeDecks: vi.fn(),
      renderDecksList: vi.fn(),
      applyActiveDeckFilter: vi.fn(),
      updateDeckIndicators: vi.fn(),
      render: vi.fn(),
      syncOverlayState: vi.fn(),
    };
    const host: DeckEditorHost = {
      refs,
      vault: { getActiveRootPath: () => ROOT },
      deckRepository,
      manager: { getPagesWithCards: () => ["Nota A", "Nota B"] },
      getDeckFile: () => deckFile,
      setDeckFile: (file) => {
        deckFile = file;
      },
      getPages: () =>
        ["Nota A", "Nota B", "Nota C"].map((title) => ({ title }) as PageData),
      getActiveDeckId: () => activeDeckId,
      setActiveDeckId: (id) => {
        activeDeckId = id;
      },
      isBusy: () => false,
      translate: (text) => text,
      toast: calls.toast,
      confirmDelete: (deckId) => {
        if (pendingDeckDeleteId !== deckId) {
          pendingDeckDeleteId = deckId;
          calls.renderDecksList();
          return false;
        }
        pendingDeckDeleteId = null;
        return true;
      },
      renderNotesList: calls.renderNotesList,
      openDecks: calls.openDecks,
      closeDecks: calls.closeDecks,
      renderDecksList: calls.renderDecksList,
      applyActiveDeckFilter: calls.applyActiveDeckFilter,
      updateDeckIndicators: calls.updateDeckIndicators,
      render: calls.render,
      syncOverlayState: calls.syncOverlayState,
      ...overrides,
    };
    const editor = new DeckEditor(host);
    return {
      refs,
      host,
      editor,
      calls,
      getDeckFile: () => deckFile,
      setDeckFile: (file: FlashcardDeckFile) => {
        deckFile = file;
      },
      getActiveDeckId: () => activeDeckId,
      setActiveDeckId: (id: string | null) => {
        activeDeckId = id;
      },
    };
  }

  beforeEach(() => {
    localStorage.clear();
  });

  it("abre un mazo existente con su nombre y sus notas marcadas", () => {
    const { editor, refs, setDeckFile } = fixture();
    setDeckFile(
      deckFileWith([storedDeck({ id: "d1", name: "Vocabulario", pageTitles: ["Nota A"] })])
    );
    editor.openDeckEditor("d1");
    expect(refs.notesTitle.textContent).toBe("Editar mazo");
    expect(refs.deckNameInput.value).toBe("Vocabulario");
    expect(refs.applyNotesButton.textContent).toBe("Guardar mazo");
    expect(refs.notesSheet.hidden).toBe(false);
    expect(editor.isDraftSelected("Nota A")).toBe(true);
    expect(editor.isDraftSelected("Nota B")).toBe(false);
  });

  it("abre un mazo nuevo con todas las notas y el nombre sin validar", () => {
    const { editor, refs } = fixture();
    editor.openNewDeckEditor();
    expect(refs.notesTitle.textContent).toBe("Nuevo mazo");
    expect(refs.deckNameInput.value).toBe("");
    expect(refs.deckNameError.textContent).toBe("");
    expect(editor.isDraftSelected("Nota A")).toBe(true);
    expect(editor.isDraftSelected("Nota B")).toBe(true);
    // Sin nombre no se puede crear, pero el error no se muestra aún.
    expect(refs.applyNotesButton.disabled).toBe(true);
  });

  it("valida el nombre y habilita guardar cuando es válido", () => {
    const { editor, refs } = fixture();
    editor.openNewDeckEditor();
    refs.deckNameInput.value = "Vocabulario";
    editor.markNameTouched();
    expect(editor.validateDeckEditorName()).toBeNull();
    expect(refs.applyNotesButton.disabled).toBe(false);
  });

  it("guarda un mazo nuevo, lo deja activo y cierra el editor", async () => {
    const { editor, refs, calls, getDeckFile, getActiveDeckId, host } = fixture();
    editor.openNewDeckEditor();
    refs.deckNameInput.value = "Vocabulario";
    editor.markNameTouched();

    await editor.saveDeckFromEditor();

    const file = getDeckFile();
    expect(file.decks).toHaveLength(1);
    expect(file.decks[0].name).toBe("Vocabulario");
    expect([...file.decks[0].pageTitles].sort()).toEqual(["Nota A", "Nota B"]);
    expect(getActiveDeckId()).toBe(file.decks[0].id);
    expect(host.deckRepository.getActiveDeckId(ROOT)).toBe(file.decks[0].id);
    expect(refs.notesSheet.hidden).toBe(true);
    expect(calls.applyActiveDeckFilter).toHaveBeenCalledTimes(1);
    expect(calls.render).toHaveBeenCalledTimes(1);
    expect(calls.openDecks).toHaveBeenCalledTimes(1);
    expect(calls.toast).toHaveBeenCalledWith("Mazo «Vocabulario» guardado");
  });

  it("si falla el guardado conserva el archivo y avisa", async () => {
    const { editor, refs, calls, getDeckFile, host } = fixture();
    editor.openNewDeckEditor();
    refs.deckNameInput.value = "Vocabulario";
    editor.markNameTouched();
    const before = getDeckFile();
    vi.spyOn(host.deckRepository, "save").mockRejectedValueOnce(new Error("disco lleno"));

    await editor.saveDeckFromEditor();

    expect(getDeckFile()).toBe(before);
    expect(calls.toast).toHaveBeenCalledWith("disco lleno");
    expect(calls.applyActiveDeckFilter).not.toHaveBeenCalled();
  });

  it("borra un mazo en dos pasos y limpia el mazo activo", async () => {
    const { editor, calls, getDeckFile, getActiveDeckId, setDeckFile, setActiveDeckId, host } =
      fixture();
    setDeckFile(deckFileWith([storedDeck({ id: "d1" })]));
    setActiveDeckId("d1");

    await editor.deleteDeck("d1");
    expect(getDeckFile().decks).toHaveLength(1);
    expect(calls.renderDecksList).toHaveBeenCalled();
    expect(calls.toast).toHaveBeenCalledWith("Pulsa «Confirmar» para eliminar el mazo.");

    await editor.deleteDeck("d1");
    expect(getDeckFile().decks).toHaveLength(0);
    expect(getActiveDeckId()).toBeNull();
    expect(host.deckRepository.getActiveDeckId(ROOT)).toBeNull();
    expect(calls.applyActiveDeckFilter).toHaveBeenCalledTimes(1);
    expect(calls.updateDeckIndicators).toHaveBeenCalledTimes(1);
    expect(calls.toast).toHaveBeenCalledWith("Mazo «Vocabulario» eliminado");
  });

  it("si falla el borrado restaura el archivo y el mazo activo", async () => {
    const { editor, calls, getDeckFile, getActiveDeckId, setDeckFile, setActiveDeckId, host } =
      fixture();
    const file = deckFileWith([storedDeck({ id: "d1" })]);
    setDeckFile(file);
    setActiveDeckId("d1");

    await editor.deleteDeck("d1");
    vi.spyOn(host.deckRepository, "save").mockRejectedValueOnce(new Error("sin permiso"));
    await editor.deleteDeck("d1");

    expect(getDeckFile()).toBe(file);
    expect(getActiveDeckId()).toBe("d1");
    expect(host.deckRepository.getActiveDeckId(ROOT)).toBe("d1");
    expect(calls.toast).toHaveBeenCalledWith("sin permiso");
  });

  it("cierra el editor y vuelve a Mazos solo si estaba editando un mazo", () => {
    const { editor, calls } = fixture();
    editor.closeNotes();
    expect(calls.openDecks).not.toHaveBeenCalled();

    editor.openNewDeckEditor();
    editor.closeNotes();
    expect(calls.openDecks).toHaveBeenCalledTimes(1);
  });

  it("marca todas las notas o un mazo completo en el borrador", () => {
    const { editor, calls } = fixture();
    const node: DeckNode = {
      id: "n-1",
      name: "Vocabulario",
      path: ["Vocabulario"],
      pageTitles: ["Nota A"],
      cardCount: 1,
      totalCardCount: 1,
      totalPageCount: 1,
      children: [],
    };
    editor.openNewDeckEditor();
    editor.setAllNotesSelected(false);
    expect(editor.isDraftSelected("Nota A")).toBe(false);
    editor.setDeckSelected(node, true);
    expect(editor.isDraftSelected("Nota A")).toBe(true);
    expect(calls.renderNotesList).toHaveBeenCalled();
  });

  it("la búsqueda vuelve a la primera página y la paginación respeta límites", () => {
    const { editor } = fixture();
    editor.openNewDeckEditor();
    editor.setNotesPagination(2, 3);
    editor.setSearch("voc");
    expect(editor.getSearch()).toBe("voc");
    expect(editor.getNotesPage()).toBe(1);
    editor.setNotesPagination(2, 3);
    expect(editor.changeNotesPage(1)).toBe(true);
    expect(editor.getNotesPage()).toBe(3);
    expect(editor.changeNotesPage(1)).toBe(false);
    expect(editor.changeNotesPage(-1)).toBe(true);
    expect(editor.getNotesPage()).toBe(2);
  });
});
