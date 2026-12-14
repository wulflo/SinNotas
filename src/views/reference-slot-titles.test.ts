import { describe, expect, it } from "vitest";
import {
  MAX_REFERENCE_NOTES,
  normalizeReferenceTitles,
  persistReferenceTitles,
  readReferenceTitles,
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
  it("recorta, deduplica, descarta vacíos y acota", () => {
    expect(normalizeReferenceTitles(["  A ", "A", "", 3, "B", "C"])).toEqual(["A", "B"]);
    expect(normalizeReferenceTitles(["A", "B", "C"], 3)).toEqual(["A", "B", "C"]);
    expect(MAX_REFERENCE_NOTES).toBe(2);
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
    expect(store.data.get(LIST)).toBe(JSON.stringify(["A", "B"]));
    expect(store.data.has(LEGACY)).toBe(false);
  });
});
