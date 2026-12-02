import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CARD_VARIANTS,
  IMAGE_SOURCE,
  IMAGE_TEXT,
  OCCLUSION_MODES,
  TABLE_TEXT,
  desktopCss,
  everyCardVariant,
  occlusionCardsForMode,
  reviewCss,
  tableCardsForVariant,
} from "./flashcard-test-matrix";

describe("matriz de tarjetas: imagen con texto en el mismo bullet", () => {
  it("cubre los 3 tipos de tarjeta", () => {
    expect(CARD_VARIANTS).toEqual(["basic-hash", "cloze", "occlusion"]);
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

describe("matriz de tarjetas: tabla en un bullet", () => {
  it.each(CARD_VARIANTS)("$variant marca el <li> de la tabla", (variant) => {
    const cards = tableCardsForVariant(variant);
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(card.answer).toContain('<li class="flashcard-table-item"><table class="markdown-table"');
      expect(card.answer).toContain(TABLE_TEXT);
    }
  });

  it("ambas superficies centran la viñeta de la tabla", () => {
    expect(desktopCss).toMatch(/\.card-question li:is\(\.flashcard-image-item, \.flashcard-table-item\),/);
    expect(desktopCss).toMatch(/li:is\(\.flashcard-image-item, \.flashcard-table-item\)::before/);
    expect(reviewCss).toMatch(/\.mobile-question li:is\(\.flashcard-image-item, \.flashcard-table-item\),/);
    expect(reviewCss).toMatch(/li:is\(\.flashcard-image-item, \.flashcard-table-item\)::before/);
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

  it("review: al revelar una cloze el texto no se achica y los bullets siguen base", () => {
    const questionSize = reviewCss.match(/\.mobile-question\s*\{[^}]*font-size:\s*([^;]+);/m)?.[1];
    const clozeSize = reviewCss.match(
      /\.mobile-card\.is-cloze\.is-revealed\s+\.mobile-answer\s*\{[^}]*font-size:\s*([^;]+);/m
    )?.[1];
    expect(questionSize).toBeTruthy();
    expect(clozeSize).toBe(questionSize);
    expect(reviewCss).toMatch(
      /\.mobile-card\.is-cloze\.is-revealed\s+\.mobile-answer :is\(ul, ol\)\s*\{[^}]*font-size:/m
    );
  });

  it("review: línea divisoria centrada y sin barra blanca de progreso", () => {
    expect(reviewCss).toMatch(/\.mobile-answer\s*\{[^}]*background-position:\s*center top/m);
    expect(reviewCss).toMatch(/\.mobile-answer\s*\{[^}]*background-size:\s*40% 2px/m);
    expect(reviewCss).toMatch(/\.mobile-progress\s*\{[^}]*display:\s*none/m);
  });

  it("desktop: la tabla queda alineada al bullet, no centrada", () => {
    expect(desktopCss).toMatch(
      /\.card-question\s+\.markdown-table,[\s\S]*?\.card-answer\s+\.markdown-table\s*\{[^}]*margin-left:\s*0/m
    );
  });

  it("desktop: al revelar una cloze el texto no se achica y los bullets siguen base", () => {
    const questionSizes = [
      ...desktopCss.matchAll(/\.card-question\s*\{[^}]*font-size:\s*([^;]+);/gm),
    ].map((match) => match[1]);
    const questionSize = questionSizes[questionSizes.length - 1];
    const clozeSize = desktopCss.match(
      /\.card-answer\.cloze-only\s*\{[^}]*font-size:\s*([^;]+);/m
    )?.[1];
    expect(questionSize).toBeTruthy();
    expect(clozeSize).toBe(questionSize);
    expect(desktopCss).toMatch(/\.card-answer\.cloze-only :is\(ul, ol\)\s*\{[^}]*font-size:/m);
  });

  it("desktop: la flecha del contexto es un SVG alineado con el texto", () => {
    const html = readFileSync(fileURLToPath(new URL("../../index.html", import.meta.url)), "utf8");
    expect(html).toMatch(/id="card-parent-arrow"[^>]*>\s*<svg /m);
    expect(desktopCss).toMatch(/\.flashcard-card-context-arrow\s*\{[^}]*display:\s*inline-flex/m);
    expect(desktopCss).toMatch(/\.flashcard-card-context-arrow svg\s*\{[^}]*stroke:\s*currentColor/m);
  });

  it("desktop: bullet centrado con la imagen y texto alineado con ella", () => {
    expect(desktopCss).toMatch(/\.block-image-line\s*\{[^}]*align-items:\s*center/m);
    expect(desktopCss).toMatch(/\.block-image-preview-text\s*\{[^}]*margin-left:\s*42px/m);
    expect(desktopCss).toMatch(/\.block-image-preview\[hidden\],[\s\S]*?\.block-image-editor\[hidden\]\s*\{[^}]*display:\s*none/m);
    expect(desktopCss).toMatch(/\.block-row\s+\.block-image-node\s*\{/);
  });
});

describe("matriz de oclusiones agrupadas", () => {
  it.each(OCCLUSION_MODES)("%s genera una tarjeta por cId y propaga el modo", (mode) => {
    const cards = occlusionCardsForMode(mode).filter((card) => card.cardType === "image-occlusion");
    expect(cards).toHaveLength(2);
    expect(cards.every((card) => card.occlusionMode === mode)).toBe(true);
    expect(cards[0].imageOcclusions).toHaveLength(2);
    expect(cards[0].occlusionAllRegions).toHaveLength(3);
    expect(cards[0].fingerprint).not.toBe(cards[1].fingerprint);
  });

  it("ambas superficies pintan las máscaras con la capa compartida", () => {
    expect(desktopCss).toMatch(/\.flashcard-image-mask-layer/);
    expect(reviewCss).toMatch(/\.mobile-image-mask-layer/);
  });
});
