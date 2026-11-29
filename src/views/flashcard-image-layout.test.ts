import { describe, expect, it } from "vitest";
import {
  CARD_VARIANTS,
  IMAGE_SOURCE,
  IMAGE_TEXT,
  desktopCss,
  everyCardVariant,
  reviewCss,
} from "./flashcard-test-matrix";

describe("matriz de tarjetas: imagen con texto en el mismo bullet", () => {
  it("cubre los 4 tipos de tarjeta", () => {
    expect(CARD_VARIANTS).toEqual(["basic-hash", "basic-colons", "cloze", "occlusion"]);
    expect(everyCardVariant().every((entry) => entry.cards.length > 0)).toBe(true);
  });

  it.each(everyCardVariant())("$variant muestra el texto debajo del <img>", ({ cards }) => {
    for (const card of cards) {
      expect(card.answer).toContain('<img class="flashcard-child-image"');
      expect(card.answer).toContain(`data-image-source="${IMAGE_SOURCE}"`);
      expect(card.answer).toContain(IMAGE_TEXT);
      expect(card.answer.indexOf(IMAGE_TEXT)).toBeGreaterThan(card.answer.indexOf("<img"));
      expect(card.answer).not.toContain(`<li>${IMAGE_SOURCE}</li>`);
    }
  });
});

describe("matriz de superficies: CSS de imagen, viñeta y tabla", () => {
  it("desktop: la imagen de un hijo es bloque y limita su tamaño", () => {
    expect(desktopCss).toMatch(/^\.flashcard-child-image\s*\{[^}]*display:\s*block/m);
    expect(desktopCss).toMatch(/^\.flashcard-child-image\s*\{[^}]*max-width:\s*100%/m);
    expect(desktopCss).toMatch(/^\.flashcard-child-image\s*\{[^}]*max-height:/m);
  });

  it("review: aplica el mismo comportamiento que desktop", () => {
    expect(reviewCss).toMatch(
      /\.mobile-question\s+\.flashcard-child-image,[\s\S]*?\.mobile-answer\s+\.flashcard-child-image\s*\{[^}]*display:\s*block/m
    );
  });

  it("desktop: la tabla queda alineada al bullet, no centrada", () => {
    expect(desktopCss).toMatch(
      /\.card-question\s+\.markdown-table,[\s\S]*?\.card-answer\s+\.markdown-table\s*\{[^}]*margin-left:\s*0/m
    );
  });

  it("desktop: bullet centrado con la imagen y texto alineado con ella", () => {
    expect(desktopCss).toMatch(/\.block-image-line\s*\{[^}]*align-items:\s*center/m);
    expect(desktopCss).toMatch(/\.block-image-preview-text\s*\{[^}]*margin-left:\s*42px/m);
    expect(desktopCss).toMatch(/\.block-image-preview\[hidden\],[\s\S]*?\.block-image-editor\[hidden\]\s*\{[^}]*display:\s*none/m);
    expect(desktopCss).toMatch(/\.block-row\s+\.block-image-node\s*\{/);
  });
});
