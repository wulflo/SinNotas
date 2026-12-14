import { describe, expect, it } from "vitest";
import type { Flashcard } from "../types";
import {
  FLASHCARD_EXPLORER_COLUMNS,
  FLASHCARD_EXPLORER_SORT_STORAGE_KEY,
  FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY,
  persistFlashcardExplorerSort,
  readFlashcardExplorerSort,
  clampFlashcardExplorerColumnWidth,
  nextFlashcardExplorerSort,
  normalizeFlashcardExplorerColumnWidths,
  sortFlashcardExplorerCards,
  updateFlashcardExplorerSelection,
  type FlashcardExplorerSortState,
} from "./flashcard-explorer-state";

function card(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: "fc-basic-p-1-b-1",
    pageTitle: "Nota",
    blockId: "b-1",
    cardType: "basic",
    question: "¿Pregunta?",
    answer: "Respuesta",
    fsrs: { stability: 1, difficulty: 5, reps: 1, lapses: 0, state: 0 },
    lastIntervalDays: 0,
    easeFactor: 2.5,
    ...overrides,
  };
}

describe("orden del listado", () => {
  const sort = (column: FlashcardExplorerSortState["column"], direction: "asc" | "desc" = "asc"): FlashcardExplorerSortState => ({ column, direction });

  it("alterna la misma columna y reinicia al cambiar", () => {
    const first = nextFlashcardExplorerSort(sort("due"), "due");
    expect(first).toEqual({ column: "due", direction: "desc" });
    expect(nextFlashcardExplorerSort(first, "due")).toEqual({ column: "due", direction: "asc" });
    expect(nextFlashcardExplorerSort(first, "page")).toEqual({ column: "page", direction: "asc" });
  });

  it("ordena por vencimiento y deja al final lo que no tiene fecha", () => {
    const cards = [
      card({ id: "c", dueMs: 300 }),
      card({ id: "a", dueMs: 100 }),
      card({ id: "b" }),
    ];
    expect(sortFlashcardExplorerCards(cards, sort("due")).map((entry) => entry.id)).toEqual(["a", "c", "b"]);
    expect(sortFlashcardExplorerCards(cards, sort("due", "desc")).map((entry) => entry.id)).toEqual(["b", "c", "a"]);
  });

  it("empata por título de nota y id", () => {
    const cards = [
      card({ id: "z", pageTitle: "B" }),
      card({ id: "y", pageTitle: "A" }),
      card({ id: "x", pageTitle: "A" }),
    ];
    expect(sortFlashcardExplorerCards(cards, sort("type")).map((entry) => entry.id)).toEqual(["x", "y", "z"]);
  });
});

describe("selección múltiple", () => {
  const visible = ["a", "b", "c", "d"];
  const empty = { ids: new Set<string>(), anchor: null };

  it("clic simple selecciona solo una", () => {
    const selection = updateFlashcardExplorerSelection(empty, visible, "b", {});
    expect([...selection.ids]).toEqual(["b"]);
    expect(selection.anchor).toBe("b");
  });

  it("Ctrl/Cmd alterna sin perder las demás", () => {
    const first = updateFlashcardExplorerSelection(empty, visible, "b", {});
    const second = updateFlashcardExplorerSelection(first, visible, "d", { ctrlKey: true });
    expect([...second.ids]).toEqual(["b", "d"]);
    const third = updateFlashcardExplorerSelection(second, visible, "b", { metaKey: true });
    expect([...third.ids]).toEqual(["d"]);
  });

  it("Shift selecciona el rango desde el ancla", () => {
    const first = updateFlashcardExplorerSelection(empty, visible, "b", {});
    const range = updateFlashcardExplorerSelection(first, visible, "d", { shiftKey: true });
    expect([...range.ids]).toEqual(["b", "c", "d"]);
    const backwards = updateFlashcardExplorerSelection(first, visible, "a", { shiftKey: true });
    expect([...backwards.ids]).toEqual(["a", "b"]);
  });

  it("Shift sin ancla cae a selección simple", () => {
    const selection = updateFlashcardExplorerSelection(empty, visible, "c", { shiftKey: true });
    expect([...selection.ids]).toEqual(["c"]);
  });
});

describe("anchos de columna", () => {
  it("acota al mínimo y al máximo global", () => {
    expect(clampFlashcardExplorerColumnWidth("card", 10)).toBe(120);
    expect(clampFlashcardExplorerColumnWidth("card", 9999)).toBe(600);
    expect(clampFlashcardExplorerColumnWidth("card", 321.4)).toBe(321);
    expect(clampFlashcardExplorerColumnWidth("card", Number.NaN)).toBe(120);
  });

  it("normaliza el JSON guardado y descarta lo inválido", () => {
    const defaults = normalizeFlashcardExplorerColumnWidths(null);
    expect(defaults.card).toBe(260);
    const stored = normalizeFlashcardExplorerColumnWidths({
      card: 9999,
      page: -5,
      type: "x",
      otra: 1,
    });
    expect(stored.card).toBe(600);
    expect(stored.page).toBe(80);
    expect(stored.type).toBe(70);
    expect(Object.keys(stored).sort()).toEqual(
      FLASHCARD_EXPLORER_COLUMNS.map((column) => column.id).sort()
    );
  });
});

describe("persistencia del orden", () => {
  function storage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
  }

  it("migra las claves del selector retirado y cae a próximo repaso", () => {
    expect(readFlashcardExplorerSort(storage())).toEqual({ column: "due", direction: "asc" });
    expect(
      readFlashcardExplorerSort(storage({ [FLASHCARD_EXPLORER_SORT_STORAGE_KEY]: "last-reviewed" }))
    ).toEqual({ column: "last", direction: "asc" });
    expect(
      readFlashcardExplorerSort(
        storage({
          [FLASHCARD_EXPLORER_SORT_STORAGE_KEY]: "created-at",
          [FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY]: "desc",
        })
      )
    ).toEqual({ column: "created", direction: "desc" });
    expect(
      readFlashcardExplorerSort(storage({ [FLASHCARD_EXPLORER_SORT_STORAGE_KEY]: "otra" }))
    ).toEqual({ column: "due", direction: "asc" });
  });

  it("persiste y tolera almacenamiento bloqueado", () => {
    const store = storage();
    persistFlashcardExplorerSort(store, { column: "page", direction: "desc" });
    expect(readFlashcardExplorerSort(store)).toEqual({ column: "page", direction: "desc" });
    const broken = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(readFlashcardExplorerSort(broken)).toEqual({ column: "due", direction: "asc" });
    expect(() => persistFlashcardExplorerSort(broken, { column: "page", direction: "asc" })).not.toThrow();
  });
});
