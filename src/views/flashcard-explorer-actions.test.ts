import { describe, expect, it, vi } from "vitest";
import type { Flashcard, PageData } from "../types";
import {
  deleteFlashcards,
  setCardsSuspended,
  type ExplorerActionsHost,
} from "./flashcard-explorer-actions";

function page(id: string, title: string, content = "Pregunta #card"): PageData {
  return {
    id,
    title,
    path: `notes/${title}.md`,
    frontmatter: [],
    blocks: [{ id: `${id}-b1`, type: "text", content, children: [] }],
  };
}

function card(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: "fc-basic-p-1-b-1",
    pageTitle: "Nota",
    blockId: "p-1-b1",
    cardType: "basic",
    question: "¿Pregunta?",
    answer: "Respuesta",
    fsrs: { stability: 1, difficulty: 5, reps: 1, lapses: 0, state: 0 },
    lastIntervalDays: 0,
    easeFactor: 2.5,
    ...overrides,
  };
}

function host(pages: PageData[], overrides: Partial<ExplorerActionsHost> = {}): ExplorerActionsHost {
  return {
    getPages: () => pages,
    savePage: vi.fn(async () => undefined),
    afterSuspendChange: vi.fn(),
    restartSession: vi.fn(),
    afterDelete: vi.fn(),
    removeOcclusionMarker: (content) => content,
    showToast: vi.fn(),
    ...overrides,
  };
}

describe("setCardsSuspended", () => {
  it("suspende el bullet y avisa", async () => {
    const pages = [page("p-1", "Nota")];
    const options = host(pages);
    await setCardsSuspended([card()], true, options);
    expect(pages[0].blocks[0].content).toContain("card-suspended:: true");
    expect(options.savePage).toHaveBeenCalledTimes(1);
    expect(options.afterSuspendChange).toHaveBeenCalled();
    expect(options.restartSession).toHaveBeenCalled();
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("suspendida"));
  });

  it("reactiva el bullet y el frontmatter", async () => {
    const pages = [page("p-1", "Nota", "Pregunta #card\ncard-suspended:: true")];
    pages[0].frontmatter = ["suspended: true"];
    const options = host(pages);
    await setCardsSuspended([card()], false, options);
    expect(pages[0].blocks[0].content).not.toContain("card-suspended");
    expect(pages[0].frontmatter).toEqual([]);
  });

  it("revierte el contenido si falla el guardado", async () => {
    const pages = [page("p-1", "Nota")];
    const options = host(pages, {
      savePage: vi.fn(async () => {
        throw new Error("sin permisos");
      }),
    });
    await setCardsSuspended([card()], true, options);
    expect(pages[0].blocks[0].content).toBe("Pregunta #card");
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("No se pudo"));
  });
});

describe("deleteFlashcards", () => {
  it("quita los marcadores conservando el texto", async () => {
    const pages = [page("p-1", "Nota", "Pregunta importante #card")];
    const options = host(pages);
    await deleteFlashcards([card()], options);
    expect(pages[0].blocks[0].content).toBe("Pregunta importante");
    expect(options.afterDelete).toHaveBeenCalled();
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("conservó"));
  });

  it("avisa si no había marcadores que quitar", async () => {
    const pages = [page("p-1", "Nota", "Sin tarjeta")];
    const options = host(pages);
    await deleteFlashcards([card()], options);
    expect(options.afterDelete).not.toHaveBeenCalled();
    expect(options.showToast).toHaveBeenCalled();
  });
});
