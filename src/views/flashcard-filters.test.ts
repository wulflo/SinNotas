import { describe, expect, it } from "vitest";
import type { Flashcard } from "../types";
import {
  FLASHCARD_FILTER_STORAGE_KEY,
  MATURE_INTERVAL_DAYS,
  appendToFlashcardFilterGroup,
  countFlashcardFilterLeaves,
  emptyFlashcardFilterGroup,
  flashcardIsDue,
  flashcardStateBucket,
  matchesFlashcardFilter,
  normalizeFlashcardFilterTree,
  persistFlashcardFilterTree,
  readFlashcardFilterTree,
  removeFlashcardFilterNode,
  type FlashcardFilterNode,
} from "./flashcard-filters";

function card(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: "fc-basic-p-1-b-1",
    pageTitle: "Nota",
    blockId: "b-1",
    cardType: "basic",
    question: "¿Pregunta?",
    answer: "Respuesta",
    fsrs: { stability: 1, difficulty: 5, reps: 1, lapses: 0, state: 2 },
    lastIntervalDays: 10,
    easeFactor: 2.5,
    ...overrides,
  };
}

function leaf(field: "state" | "suspended" | "leeched" | "due", value: string): FlashcardFilterNode {
  return { kind: "filter", id: `${field}-${value}`, field, value };
}

describe("estado de la tarjeta", () => {
  it("clasifica nueva, en aprendizaje, joven y madura", () => {
    expect(flashcardStateBucket(card({ fsrs: { ...card().fsrs, state: 0 } }))).toBe("new");
    expect(flashcardStateBucket(card({ fsrs: { ...card().fsrs, state: 1 } }))).toBe("learning");
    expect(flashcardStateBucket(card({ fsrs: { ...card().fsrs, state: 3 } }))).toBe("learning");
    expect(flashcardStateBucket(card({ fsrs: { ...card().fsrs, state: 2 }, lastIntervalDays: 5 }))).toBe("young");
    expect(
      flashcardStateBucket(
        card({ fsrs: { ...card().fsrs, state: 2 }, lastIntervalDays: MATURE_INTERVAL_DAYS })
      )
    ).toBe("mature");
    // Suspender es un estado propio: prevalece sobre la programación.
    expect(flashcardStateBucket(card({ suspended: true }))).toBe("suspended");
  });

  it("considera vencida la tarjeta sin fecha o con fecha pasada", () => {
    const now = Date.parse("2026-12-13T12:00:00.000Z");
    expect(flashcardIsDue(card({ dueDate: "2026-12-12T00:00:00.000Z" }), now)).toBe(true);
    expect(flashcardIsDue(card({ dueDate: "2026-12-14T00:00:00.000Z" }), now)).toBe(false);
    expect(flashcardIsDue(card({ dueMs: now - 1 }), now)).toBe(true);
    expect(flashcardIsDue(card({ dueMs: now + 1 }), now)).toBe(false);
    expect(flashcardIsDue(card(), now)).toBe(true);
  });
});

describe("árbol de filtros de tarjetas", () => {
  const now = Date.parse("2026-12-13T12:00:00.000Z");

  it("un grupo vacío no restringe", () => {
    const tree = emptyFlashcardFilterGroup();
    expect(matchesFlashcardFilter(card(), tree, now)).toBe(true);
  });

  it("combina hojas con AND y OR, también anidadas", () => {
    const matureSuspended: FlashcardFilterNode = {
      kind: "group",
      id: "root",
      logic: "and",
      children: [leaf("state", "mature"), leaf("suspended", "no")],
    };
    expect(matchesFlashcardFilter(card({ lastIntervalDays: 30 }), matureSuspended, now)).toBe(true);
    expect(matchesFlashcardFilter(card({ lastIntervalDays: 30, suspended: true }), matureSuspended, now)).toBe(false);

    const anyOf: FlashcardFilterNode = {
      kind: "group",
      id: "root",
      logic: "or",
      children: [leaf("state", "new"), leaf("leeched", "yes")],
    };
    expect(matchesFlashcardFilter(card({ fsrs: { ...card().fsrs, state: 0 } }), anyOf, now)).toBe(true);
    expect(matchesFlashcardFilter(card({ leeched: true }), anyOf, now)).toBe(true);
    expect(matchesFlashcardFilter(card(), anyOf, now)).toBe(false);

    const nested: FlashcardFilterNode = {
      kind: "group",
      id: "root",
      logic: "or",
      children: [
        { kind: "group", id: "g1", logic: "and", children: [leaf("due", "due"), leaf("suspended", "yes")] },
        leaf("state", "young"),
      ],
    };
    expect(matchesFlashcardFilter(card({ suspended: true }), nested, now)).toBe(true);
  });

  it("normaliza árboles guardados y rechaza campos o valores inválidos", () => {
    const valid: FlashcardFilterNode = {
      kind: "group",
      id: "root",
      logic: "or",
      children: [leaf("state", "mature"), { kind: "group", id: "g", logic: "and", children: [leaf("due", "not-due")] }],
    };
    expect(normalizeFlashcardFilterTree(valid)).toEqual(valid);
    expect(countFlashcardFilterLeaves(normalizeFlashcardFilterTree(valid))).toBe(2);

    const invalidField = normalizeFlashcardFilterTree({
      kind: "group",
      id: "r",
      logic: "and",
      children: [{ kind: "filter", id: "x", field: "otro", value: "sí" }],
    });
    expect(invalidField.kind === "group" ? invalidField.children : []).toEqual([]);
    const invalidValue = normalizeFlashcardFilterTree({
      kind: "group",
      id: "r",
      logic: "and",
      children: [{ kind: "filter", id: "x", field: "state", value: "otro" }],
    });
    expect(invalidValue.kind === "group" ? invalidValue.children : []).toEqual([]);
    expect(normalizeFlashcardFilterTree("basura").kind).toBe("group");
  });

  it("añade, actualiza y quita nodos sin tocar la raíz", () => {
    let tree = emptyFlashcardFilterGroup("and");
    tree = appendToFlashcardFilterGroup(tree, tree.id, leaf("state", "new"));
    const rootId = tree.id;
    if (tree.kind !== "group") return;
    expect(tree.children).toHaveLength(1);
    tree = removeFlashcardFilterNode(tree, tree.children[0].id);
    expect(tree.kind === "group" && tree.children).toHaveLength(0);
    expect(tree.id).toBe(rootId);
  });
});

describe("persistencia del árbol de filtros", () => {
  function storage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
  }

  it("guarda y relee el árbol", () => {
    const store = storage();
    const tree = emptyFlashcardFilterGroup("or");
    persistFlashcardFilterTree(store, tree);
    expect(readFlashcardFilterTree(store)).toEqual(tree);
  });

  it("tolera JSON corrupto y almacenamiento bloqueado", () => {
    expect(readFlashcardFilterTree(storage({ [FLASHCARD_FILTER_STORAGE_KEY]: "{no" })).kind).toBe("group");
    const broken = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(readFlashcardFilterTree(broken).kind).toBe("group");
    expect(() => persistFlashcardFilterTree(broken, emptyFlashcardFilterGroup())).not.toThrow();
  });
});
