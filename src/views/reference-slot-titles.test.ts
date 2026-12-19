import { describe, expect, it } from "vitest";
import {
  MAX_REFERENCE_NOTES,
  normalizeReferenceTitles,
  parseReferenceActiveTab,
  persistReferenceTitles,
  readReferenceTitles,
  serializeReferenceActiveTab,
  type ReferenceTitlesStorage,
} from "./reference-slot-titles";

function storage(initial: Record<string, string> = {}): ReferenceTitlesStorage & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const LIST = "refs";
const LEGACY = "ref";

describe("normalizeReferenceTitles", () => {
  it("conserva las ranuras vacías, deduplica y acota al máximo", () => {
    expect(normalizeReferenceTitles(["  A ", "A", "", 3, "B"])).toEqual(["A", "", "", "", "B"]);
    expect(normalizeReferenceTitles(["A", "B", "C"], 3)).toEqual(["A", "B", "C"]);
    expect(
      normalizeReferenceTitles(Array.from({ length: 12 }, (_, index) => `N${index}`))
    ).toHaveLength(10);
    expect(MAX_REFERENCE_NOTES).toBe(10);
  });
});

describe("readReferenceTitles", () => {
  it("lee la lista guardada", () => {
    expect(readReferenceTitles(storage({ [LIST]: JSON.stringify(["A", "B"]) }), LIST, LEGACY)).toEqual(["A", "B"]);
  });

  it("una lista vacía deja una ranura vacía", () => {
    expect(readReferenceTitles(storage({ [LIST]: "[]" }), LIST, LEGACY)).toEqual([""]);
  });

  it("migra la clave antigua de una sola nota", () => {
    expect(readReferenceTitles(storage({ [LEGACY]: " Antigua " }), LIST, LEGACY)).toEqual(["Antigua"]);
  });

  it("tolera JSON corrupto", () => {
    expect(readReferenceTitles(storage({ [LIST]: "{no-json" }), LIST, LEGACY)).toEqual([""]);
  });
});

describe("persistReferenceTitles", () => {
  it("guarda normalizado y borra la clave antigua", () => {
    const store = storage({ [LEGACY]: "Antigua" });
    persistReferenceTitles(store, LIST, LEGACY, [" A ", "A", "B", "C"]);
    expect(store.data.get(LIST)).toBe(JSON.stringify(["A", "", "B", "C"]));
    expect(store.data.has(LEGACY)).toBe(false);
  });
});

describe("pestaña activa de referencias", () => {
  it("interpreta graph o un índice válido y cae a la primera", () => {
    expect(parseReferenceActiveTab("graph", 3)).toBe("graph");
    expect(parseReferenceActiveTab("2", 3)).toBe(2);
    expect(parseReferenceActiveTab("5", 3)).toBe(0);
    expect(parseReferenceActiveTab(null, 0)).toBe("graph");
    expect(serializeReferenceActiveTab("graph")).toBe("graph");
    expect(serializeReferenceActiveTab(1)).toBe("1");
  });
});
