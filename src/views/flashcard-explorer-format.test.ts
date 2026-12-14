// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { Flashcard } from "../types";
import {
  flashcardSearchHaystack,
  flashcardTypeLabel,
  formatFlashcardDate,
  plainFlashcardPreview,
} from "./flashcard-explorer-format";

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

describe("formatFlashcardDate", () => {
  it("distingue sin registro, inválida y válida", () => {
    expect(formatFlashcardDate()).toBe("Sin registro");
    expect(formatFlashcardDate("no-es-fecha")).toBe("Fecha no válida");
    expect(formatFlashcardDate("2026-12-03T10:00:00.000Z")).toContain("2026");
  });
});

describe("plainFlashcardPreview", () => {
  it("quita el HTML y colapsa espacios", () => {
    expect(plainFlashcardPreview(card({ question: "<strong>Hola</strong>\n  mundo" }))).toBe("Hola mundo");
  });

  it("usa textos propios para imagen y vacío", () => {
    expect(plainFlashcardPreview(card({ cardType: "image-occlusion" }))).toBe("Imagen");
    expect(plainFlashcardPreview(card({ question: "<span></span>" }))).toBe("Sin contenido");
  });
});

describe("flashcardSearchHaystack", () => {
  it("reutiliza searchText si existe", () => {
    expect(flashcardSearchHaystack(card({ searchText: "ya normalizado" }))).toBe("ya normalizado");
  });

  it("normaliza nota, pregunta y respuesta", () => {
    const haystack = flashcardSearchHaystack(
      card({ pageTitle: "Rust Core", question: "<b>WebView2</b>", answer: "Windows" })
    );
    expect(haystack).toContain("rust core");
    expect(haystack).toContain("webview2");
    expect(haystack).toContain("windows");
  });
});

describe("flashcardTypeLabel", () => {
  it("etiqueta los tres tipos", () => {
    expect(flashcardTypeLabel(card())).toBe("Básica");
    expect(flashcardTypeLabel(card({ cardType: "cloze" }))).toBe("Cloze");
    expect(flashcardTypeLabel(card({ cardType: "image-occlusion" }))).toBe("Imagen");
  });
});
