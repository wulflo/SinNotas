/**
 * Matriz reutilizable de superficies y tipos de tarjeta.
 *
 * Cualquier cambio en renderizado de flashcards, imágenes en bullets, tablas,
 * JSX/HTML del manager o CSS de repaso debe ampliar `flashcard-image-layout.test.ts`
 * usando esta matriz: los 4 tipos de tarjeta y las dos superficies (desktop y
 * review) se comprueban siempre juntos.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { BlockNode, Flashcard, PageData } from "../types";
import { FlashcardsManager } from "./flashcards-manager";

const root = fileURLToPath(new URL("../..", import.meta.url));

export const desktopCss = readFileSync(`${root}src/style.css`, "utf8");
export const reviewCss = readFileSync(`${root}src/mobile/mobile.css`, "utf8");

export const IMAGE_SOURCE = "assets/foto.png";
export const IMAGE_TEXT = "texto debajo de la imagen";

export const CARD_VARIANTS = ["basic-hash", "basic-colons", "cloze", "occlusion"] as const;
export type CardVariant = (typeof CARD_VARIANTS)[number];

function imageChild(): BlockNode {
  return {
    id: "child-img",
    type: "image",
    content: `${IMAGE_SOURCE}\n${IMAGE_TEXT}`,
    imageAlt: "foto",
    children: [],
  };
}

export function pageForVariant(variant: CardVariant): PageData {
  let rootContent: string;
  switch (variant) {
    case "basic-hash":
      rootContent = "Pregunta #card";
      break;
    case "basic-colons":
      rootContent = "Pregunta :: Respuesta";
      break;
    case "cloze":
      rootContent = "Texto ==cloze== #card";
      break;
    case "occlusion": {
      const regions = [
        {
          source: "assets/x.png",
          x: 0.1,
          y: 0.2,
          width: 0.3,
          height: 0.4,
          shape: "rect",
          hint: "zona",
        },
      ];
      rootContent = `![[assets/x.png]]\nimage-occlusions:: ${JSON.stringify(regions)}`;
      break;
    }
  }
  return {
    id: `page-${variant}`,
    title: `Prueba ${variant}`,
    path: `prueba-${variant}.md`,
    blocks: [{ id: "root", type: "text", content: rootContent, children: [imageChild()] }],
    frontmatter: [],
    blockCount: 1,
    blocksLoaded: true,
  };
}

export function cardsForVariant(variant: CardVariant): Flashcard[] {
  const manager = new FlashcardsManager();
  return manager.scanVault([pageForVariant(variant)], "new-first");
}

/** Todas las variantes con sus tarjetas, para no olvidar ninguna al ampliar. */
export function everyCardVariant(): Array<{ variant: CardVariant; cards: Flashcard[] }> {
  return CARD_VARIANTS.map((variant) => ({ variant, cards: cardsForVariant(variant) }));
}
