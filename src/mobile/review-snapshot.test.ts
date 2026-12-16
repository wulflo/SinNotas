import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import type { ReviewProgressEvent } from "../store/review-progress";
import { FlashcardsManager } from "../views/flashcards-manager";
import {
  applyReviewSnapshot,
  locateReviewBlock,
  type ReviewSnapshotHost,
} from "./review-snapshot";

const beforeContent =
  "Pregunta #card\ncard-s:: 1\ncard-d:: 5\ncard-s-fast:: 0.8\ncard-reps:: 1\nlast-reviewed:: 2026-12-01T10:00:00.000Z\ninterval-days:: 2\ndue-date:: 2026-12-03T10:00:00.000Z\ncard-state:: 2";
const afterContent =
  "Pregunta #card\ncard-s:: 2\ncard-d:: 5\ncard-s-fast:: 1.6\ncard-reps:: 2\nlast-reviewed:: 2026-12-03T10:00:00.000Z\ninterval-days:: 5\ndue-date:: 2026-12-08T10:00:00.000Z\ncard-state:: 2";
const before = FlashcardsManager.readScheduleSnapshot(beforeContent);
const after = FlashcardsManager.readScheduleSnapshot(afterContent);

function page(content = afterContent): PageData {
  return {
    id: "p-1",
    title: "Nota",
    path: "nota.md",
    blocks: [{ id: "b-1", type: "text", content, children: [] }],
  };
}

function event(overrides: Partial<ReviewProgressEvent> = {}): ReviewProgressEvent {
  return {
    id: "e-1",
    pageId: "p-1",
    blockId: "b-1",
    cardId: "fc-basic-p-1-b-1",
    cardFingerprint: "",
    before,
    after,
    ...overrides,
  } as ReviewProgressEvent;
}

function host(pages: PageData[], overrides: Partial<ReviewSnapshotHost> = {}): ReviewSnapshotHost {
  return {
    getPages: () => pages,
    savePage: vi.fn(async () => undefined),
    showToast: vi.fn(),
    resetHistory: vi.fn(),
    ...overrides,
  };
}

describe("locateReviewBlock", () => {
  it("encuentra el bloque por página e id", () => {
    const target = locateReviewBlock(event(), [page()], after);
    expect(target?.page.id).toBe("p-1");
    expect(target?.block.id).toBe("b-1");
  });

  it("devuelve null si el snapshot no coincide", () => {
    expect(locateReviewBlock(event(), [page()], before)).toBeNull();
  });
});

describe("applyReviewSnapshot", () => {
  it("deshace el repaso y reinicia el historial", async () => {
    const pages = [page()];
    const options = host(pages);
    await expect(applyReviewSnapshot(event(), "undo", options)).resolves.toBe(true);
    const applied = FlashcardsManager.readScheduleSnapshot(pages[0].blocks[0].content);
    expect(applied).toMatchObject(before);
    expect(options.savePage).toHaveBeenCalled();
    expect(options.resetHistory).toHaveBeenCalledWith(pages[0]);
  });

  it("avisa si la tarjeta cambió en otro dispositivo", async () => {
    const options = host([page()], {});
    const other = event({
      after: before,
      cardFingerprint: FlashcardsManager.cardFingerprint(afterContent, "basic"),
    });
    await expect(applyReviewSnapshot(other, "undo", options)).resolves.toBe(false);
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("no se puede aplicar"));
    expect(options.savePage).not.toHaveBeenCalled();
  });

  it("avisa si no encuentra la tarjeta", async () => {
    const options = host([], {});
    await expect(applyReviewSnapshot(event(), "undo", options)).resolves.toBe(false);
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("No se encontró"));
  });

  it("revierte el contenido si falla el guardado", async () => {
    const pages = [page()];
    const options = host(pages, {
      savePage: vi.fn(async () => {
        throw new Error("sin permisos");
      }),
    });
    await expect(applyReviewSnapshot(event(), "undo", options)).resolves.toBe(false);
    expect(pages[0].blocks[0].content).toBe(afterContent);
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("No se pudo guardar"));
  });
});
