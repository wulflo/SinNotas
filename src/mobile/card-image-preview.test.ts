// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { Flashcard } from "../types";
import { CardImagePreview } from "./card-image-preview";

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

describe("CardImagePreview", () => {
  it("resuelve rutas locales en modo web y las cachea", async () => {
    const preview = new CardImagePreview(() => null);
    expect(await preview.resolveImageUrl()).toBeNull();
    expect(await preview.resolveImageUrl("data:image/png;base64,AA")).toBe(
      "data:image/png;base64,AA"
    );
    const first = await preview.resolveImageUrl("assets/foto.png");
    const second = await preview.resolveImageUrl("assets/foto.png");
    expect(first).toBe("assets/foto.png");
    expect(second).toBe(first);
  });

  it("crea el viewport con imagen, máscara y controles de zoom", () => {
    const preview = new CardImagePreview(() => null);
    const element = preview.create(card({ imageSource: "assets/foto.png" }), false);
    expect(element.className).toBe("mobile-image-viewport");
    expect(element.querySelector("img")).toBeTruthy();
    expect(element.querySelector(".mobile-image-mask-layer")).toBeTruthy();
    expect(element.querySelector(".mobile-image-zoom-controls")?.hasAttribute("hidden")).toBe(true);
  });
});
