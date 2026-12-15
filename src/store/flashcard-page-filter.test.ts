import { describe, expect, it } from "vitest";
import {
  FLASHCARD_PAGES_STORAGE_KEY,
  readFlashcardPageFilter,
  writeFlashcardPageFilter,
} from "./flashcard-page-filter";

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

describe("filtro de notas de Flashcards", () => {
  it("lee la lista guardada y descarta valores no string", () => {
    expect(
      readFlashcardPageFilter(
        storage({ [FLASHCARD_PAGES_STORAGE_KEY]: JSON.stringify(["A", 3, "B"]) })
      )
    ).toEqual(["A", "B"]);
  });

  it("un array vacío se conserva y lo inválido cae a null", () => {
    expect(readFlashcardPageFilter(storage({ [FLASHCARD_PAGES_STORAGE_KEY]: "[]" }))).toEqual([]);
    expect(readFlashcardPageFilter(storage())).toBeNull();
    expect(
      readFlashcardPageFilter(storage({ [FLASHCARD_PAGES_STORAGE_KEY]: "{no-json" }))
    ).toBeNull();
    expect(
      readFlashcardPageFilter(storage({ [FLASHCARD_PAGES_STORAGE_KEY]: '{"a":1}' }))
    ).toBeNull();
  });

  it("escribe la lista o null y tolera almacenamiento bloqueado", () => {
    const store = storage();
    writeFlashcardPageFilter(store, ["A", "B"]);
    expect(store.data.get(FLASHCARD_PAGES_STORAGE_KEY)).toBe(JSON.stringify(["A", "B"]));
    writeFlashcardPageFilter(store, null);
    expect(store.data.get(FLASHCARD_PAGES_STORAGE_KEY)).toBe("null");

    const broken = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(readFlashcardPageFilter(broken)).toBeNull();
    expect(() => writeFlashcardPageFilter(broken, ["A"])).not.toThrow();
  });
});
