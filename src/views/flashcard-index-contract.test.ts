import { describe, expect, it } from "vitest";
import {
  CARD_INDEX_RELATIVE_PATH,
  CARD_INDEX_SCHEMA_VERSION,
  CARD_INDEX_STORAGE_KEY,
  cardId,
  contentFingerprint,
  emptyCardIndex,
  isCardIndexFile,
  isValidCardIdWindow,
  parseCardIndex,
  serializeCardIndex,
  type CardIndexEntry,
} from "./flashcard-index-contract";

const entry: CardIndexEntry = {
  page_path: "pages/Modelos de memoria.md",
  page_title: "Modelos de memoria",
  block_id: "b-1",
  card_type: "basic",
  fingerprint: 123456,
  due: 1_700_000_000_000,
  stability: 4.8,
  stability_fast: 3.8,
  difficulty: 5.2,
  reps: 3,
  lapses: 1,
  last_review: 1_699_000_000_000,
  state: 2,
  step: -1,
  flags: 0,
  card_count: 1,
  search_text: "Pregunta :: Respuesta",
};

describe("contrato del índice de flashcards", () => {
  it("fija la ruta del binario y la clave web (espejo con Rust)", () => {
    expect(CARD_INDEX_RELATIVE_PATH).toBe(".sinnotas/repetition/cards-index.bin");
    expect(CARD_INDEX_STORAGE_KEY).toBe("sinnotas-repetition-index-v1");
    expect(CARD_INDEX_SCHEMA_VERSION).toBe(3);
  });

  it("ID y fingerprint coinciden con el espejo Rust", () => {
    expect(cardId("pages/Modelos de memoria.md", "b-1")).toBe("ci-pages/Modelos de memoria.md::b-1");
    expect(contentFingerprint("a")).toBe(0xe40c292c);
  });

  it("round-trip del índice derivado", () => {
    const index = { ...emptyCardIndex(), vault_fingerprint: 99, entries: { "fc-1": entry } };
    const parsed = parseCardIndex(serializeCardIndex(index));
    expect(parsed).toEqual(index);
    expect(isCardIndexFile(parsed)).toBe(true);
  });

  it("descarta un índice de otra versión o corrupto en vez de usarlo", () => {
    const stale = { ...emptyCardIndex(), schema_version: CARD_INDEX_SCHEMA_VERSION + 1 };
    expect(isCardIndexFile(stale)).toBe(false);
    expect(parseCardIndex(JSON.stringify(stale))).toEqual(emptyCardIndex());
    expect(parseCardIndex("{no es json")).toEqual(emptyCardIndex());
    expect(parseCardIndex(null)).toEqual(emptyCardIndex());
  });

  it("rechaza entradas incompletas y ventanas que no son solo IDs", () => {
    const bad = { ...emptyCardIndex(), entries: { "fc-1": { ...entry, reps: undefined } } };
    expect(isCardIndexFile(bad)).toBe(false);
    expect(isValidCardIdWindow({ ids: ["fc-1"], total: 1, offset: 0 })).toBe(true);
    expect(isValidCardIdWindow({ ids: [{ card: 1 }], total: 1, offset: 0 })).toBe(false);
  });
});
