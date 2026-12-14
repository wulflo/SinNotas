/**
 * Matriz reutilizable de superficies y tipos de tarjeta.
 *
 * Cualquier cambio en renderizado de flashcards, imágenes en bullets, tablas,
 * JSX/HTML del manager o CSS de repaso debe ampliar `flashcard-image-layout.test.ts`
 * usando esta matriz: los 3 tipos de tarjeta y las dos superficies (desktop y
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
export const TABLE_TEXT = "Celda 1";

export const CARD_VARIANTS = ["basic-hash", "cloze", "occlusion"] as const;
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

function tableChild(): BlockNode {
  return {
    id: "child-table",
    type: "text",
    content: `| Columna 1 | Columna 2 |\n| --- | --- |\n| ${TABLE_TEXT} | Celda 2 |`,
    children: [],
  };
}

export function pageForVariant(variant: CardVariant): PageData {
  let rootContent: string;
  switch (variant) {
    case "basic-hash":
      rootContent = "Pregunta #card";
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

/** Variantes con un bullet hijo que contiene una tabla Markdown. */
export function tableCardsForVariant(variant: CardVariant): Flashcard[] {
  const page = pageForVariant(variant);
  page.blocks[0].children = [tableChild()];
  const manager = new FlashcardsManager();
  return manager.scanVault([page], "new-first");
}

export const CODE_INLINE_MATH = "$$x$$";
export const CODE_FENCE_MATH = "$$y$$";
export const REAL_MATH = "$$z$$";

/** Precedencia de render: el código (inline y cercado) gana al LaTeX doble,
 *  y un `$$…$$` real fuera de código sigue siendo matemáticas de bloque. */
export function codePrecedenceCardsForVariant(variant: CardVariant): Flashcard[] {
  const page = pageForVariant(variant);
  page.blocks[0].children = [
    {
      id: "child-code-precedence",
      type: "text",
      content: [
        `En línea \`${CODE_INLINE_MATH}\` y en bloque:`,
        "```",
        CODE_FENCE_MATH,
        "```",
        `Y matemáticas de verdad:`,
        REAL_MATH,
      ].join("\n"),
      children: [],
    },
  ];
  const manager = new FlashcardsManager();
  return manager.scanVault([page], "new-first");
}

export const OCCLUSION_MODES = ["hide-one", "hide-all"] as const;
export type OcclusionModeVariant = (typeof OCCLUSION_MODES)[number];

/** Oclusiones agrupadas: dos cIds, tres regiones, para comprobar que se
 *  generan dos tarjetas y que el modo llega a ambas superficies. */
export function occlusionCardsForMode(mode: OcclusionModeVariant): Flashcard[] {
  const regions = [
    { source: "assets/x.png", x: 0.1, y: 0.1, width: 0.2, height: 0.2, cId: 1 },
    { source: "assets/x.png", x: 0.35, y: 0.1, width: 0.2, height: 0.2, cId: 1 },
    { source: "assets/x.png", x: 0.7, y: 0.1, width: 0.2, height: 0.2, cId: 2 },
  ];
  const manager = new FlashcardsManager();
  return manager.scanVault(
    [{
      id: `page-occlusion-${mode}`,
      title: `Oclusión ${mode}`,
      path: `oclusion-${mode}.md`,
      blocks: [{
        id: "root",
        type: "text",
        content: `![[assets/x.png]]\nimage-occlusions:: ${JSON.stringify(regions)}\nocclusion-mode:: ${mode}`,
        children: [],
      }],
      frontmatter: [],
      blockCount: 1,
      blocksLoaded: true,
    }],
    "new-first"
  );
}
