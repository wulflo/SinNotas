import { describe, expect, it } from "vitest";
import type { ReviewProgressEvent } from "../store/review-progress";
import type { BlockNode, Flashcard, PageData } from "../types";
import { FlashcardsManager } from "./flashcards-manager";
import { findReviewCardTarget, locateReviewBlock, reviewCardIdForBlock } from "./review-target";

const CONTENT = "¿Pregunta? :: Respuesta #card";
const reviewed = "2026-11-26T10:00:00.000Z";

function block(id: string, content = CONTENT): BlockNode {
  return { id, type: "text", content, children: [] };
}

function page(id: string, title: string, blocks: BlockNode[]): PageData {
  return { id, title, path: `notes/${title}.md`, blocks };
}

function card(pageId: string, blockId: string, content = CONTENT): Flashcard {
  return {
    id: `fc-basic-${pageId}-${blockId}`,
    pageTitle: "Título duplicado",
    blockId,
    question: "",
    answer: "",
    fsrs: { stability: 1, difficulty: 5, reps: 0, lapses: 0, state: 0 },
    lastIntervalDays: 0,
    easeFactor: 2.5,
    cardType: "basic",
    fingerprint: FlashcardsManager.cardFingerprint(content, "basic"),
  };
}

const byTitle = (title: string) => pages.find((candidate) => candidate.title === title);
let pages: PageData[];

function event(blockId: string, pageId: string): ReviewProgressEvent {
  return {
    id: "ev-1",
    at: reviewed,
    date: "2026-11-26",
    deviceId: "test",
    updatedAt: reviewed,
    state: "applied",
    pageId,
    blockId,
    cardId: `fc-basic-${pageId}-${blockId}`,
    cardFingerprint: FlashcardsManager.cardFingerprint(CONTENT, "basic"),
    rating: 3,
    before: {},
    after: { lastReviewDate: reviewed },
  };
}

describe("findReviewCardTarget", () => {
  it("el id de página gana sobre un título repetido", () => {
    pages = [
      page("p-otra", "Título duplicado", [block("b-1", "otra tarjeta")]),
      page("p-correcta", "Título duplicado", [block("b-1")]),
    ];
    const target = findReviewCardTarget(card("p-correcta", "b-1"), pages, {
      findPageByTitle: byTitle,
    });
    expect(target?.page.id).toBe("p-correcta");
    expect(target?.block.content).toBe(CONTENT);
  });

  it("respeta la política de fallback de cada superficie", () => {
    pages = [page("p-correcta", "Nota", [block("b-otro")])];
    const desktop = findReviewCardTarget(card("p-correcta", "b-inexistente"), pages, {
      findPageByTitle: byTitle,
    });
    expect(desktop).toBeNull();

    const mobile = findReviewCardTarget(card("p-correcta", "b-inexistente"), pages, {
      findPageByTitle: byTitle,
      fallbackWhenBlockMissing: true,
    });
    expect(mobile?.block.id).toBe("b-otro");
  });

  it("si la huella no coincide busca dentro de la misma nota", () => {
    pages = [page("p-correcta", "Nota", [block("b-1", "otra cosa"), block("b-2")])];
    const target = findReviewCardTarget(card("p-correcta", "b-1"), pages, {
      findPageByTitle: byTitle,
    });
    expect(target?.block.id).toBe("b-2");
  });
});

describe("locateReviewBlock", () => {
  it("encuentra el bloque aunque cambiara el b-N y salta notas sin bloques", () => {
    pages = [
      { ...page("p-descargada", "Otra", [block("b-1")]), blocksLoaded: false },
      page("p-correcta", "Nota", [block("b-nuevo", `${CONTENT}\nlast-reviewed:: ${reviewed}`)]),
    ];
    const target = locateReviewBlock(event("b-viejo", "p-correcta"), pages, {
      findPageByTitle: byTitle,
      expected: { lastReviewDate: reviewed },
    });
    expect(target?.page.id).toBe("p-correcta");
    expect(target?.block.id).toBe("b-nuevo");
  });
});

describe("locateReviewBlock — F5.11 relocaliza por huella", () => {
  const reviewedTarget = `${CONTENT}\nlast-reviewed:: ${reviewed}`;

  it("insertar/borrar bullets y renombrar la nota no aplica a otra tarjeta", () => {
    const pages2 = [
      page("p-nota", "Nombre renombrado", [
        block("b-9", "un bullet insertado antes"),
        block("b-1", "B :: b #card"),
        block("b-3", reviewedTarget),
      ]),
    ];
    const ev = event("b-2", "p-nota"); // blockId viejo
    const target = locateReviewBlock(ev, pages2, {
      findPageByTitle: (title) => pages2.find((candidate) => candidate.title === title),
      expected: { lastReviewDate: reviewed },
    });
    expect(target?.page.id).toBe("p-nota");
    expect(target?.block.id).toBe("b-3");
    expect(target?.block.content).toBe(reviewedTarget);
  });

  it("un evento de la tarjeta A no cae en la tarjeta B", () => {
    const pages2 = [
      page("p-nota", "Nota", [
        block("b-1", "B :: b #card"),
        block("b-2", reviewedTarget),
      ]),
    ];
    const ev = event("b-1", "p-nota"); // apunta a B pero huella/instantánea de A
    const target = locateReviewBlock(ev, pages2, {
      findPageByTitle: (title) => pages2.find((candidate) => candidate.title === title),
      expected: { lastReviewDate: reviewed },
    });
    expect(target?.block.id).toBe("b-2");
  });

  it("si la huella no existe no devuelve otra tarjeta", () => {
    const pages2 = [page("p-nota", "Nota", [block("b-1", "B :: b #card")])];
    const ev = event("b-1", "p-nota");
    const target = locateReviewBlock(ev, pages2, {
      findPageByTitle: (title) => pages2.find((candidate) => candidate.title === title),
      expected: { lastReviewDate: reviewed },
    });
    expect(target).toBeNull();
  });
});

describe("reviewCardIdForBlock", () => {
  it("sustituye solo el sufijo del bloque", () => {
    expect(reviewCardIdForBlock("fc-cloze-p-a-b-3", "b-3", "b-9")).toBe("fc-cloze-p-a-b-9");
    expect(reviewCardIdForBlock("fc-cloze-p-a-b-3", "b-4", "b-9")).toBe("fc-cloze-p-a-b-3");
  });

  it("conserva el índice cuando el bloque genera varias tarjetas", () => {
    expect(reviewCardIdForBlock("fc-cloze-p-a-b-3-2", "b-3", "b-9")).toBe("fc-cloze-p-a-b-9-2");
    expect(reviewCardIdForBlock("fc-image-p-a-b-3-1", "b-3", "b-9")).toBe("fc-image-p-a-b-9-1");
    expect(reviewCardIdForBlock("fc-cloze-p-a-b-3-2", "b-4", "b-9")).toBe("fc-cloze-p-a-b-3-2");
  });
});

describe("findReviewCardTarget — huella de oclusión agrupada", () => {
  it("encuentra el bloque de una tarjeta de oclusión agrupada (discriminador de grupo)", () => {
    const regs = [
      { source: "assets/x.png", x: 0.1, y: 0.1, width: 0.2, height: 0.2, cId: 1 },
      { source: "assets/x.png", x: 0.4, y: 0.1, width: 0.2, height: 0.2, cId: 1 },
      { source: "assets/x.png", x: 0.7, y: 0.1, width: 0.2, height: 0.2, cId: 2 },
    ];
    const content = `![[assets/x.png]]\nimage-occlusions:: ${JSON.stringify(regs)}\nocclusion-mode:: hide-all`;
    const page: PageData = {
      id: "p-occ", title: "Occ", path: "pages/Occ.md", updatedAt: "", revisions: [],
      blocks: [{ id: "b-occ", type: "image", content, children: [], collapsed: false }],
    };
    const manager = new FlashcardsManager();
    manager.scanVault([page], "new-first");
    const cards = manager.getAllCards().filter((c) => c.cardType === "image-occlusion");
    expect(cards.length).toBe(2); // una por grupo
    for (const card of cards) {
      const target = findReviewCardTarget(card, [page], { findPageByTitle: () => page, fallbackWhenBlockMissing: true });
      expect(target?.block.id).toBe("b-occ");
    }
  });
});
