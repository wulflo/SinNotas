// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import { MobilePageHistory, type PageHistoryHost } from "./page-history";

function page(content = "uno"): PageData {
  return {
    id: "p-1",
    title: "Nota",
    path: "nota.md",
    blocks: [{ id: "b-1", type: "text", content, children: [] }],
  };
}

function host(pages: PageData[], overrides: Partial<PageHistoryHost> = {}): PageHistoryHost & {
  undoButton: HTMLButtonElement;
  redoButton: HTMLButtonElement;
} {
  const undoButton = document.createElement("button");
  const redoButton = document.createElement("button");
  return {
    undoButton,
    redoButton,
    getPages: () => pages,
    getCurrentCardPageTitle: () => "Nota",
    isBusy: () => false,
    isHistoryActionInFlight: () => false,
    setHistoryActionInFlight: vi.fn(),
    canUndoReview: () => false,
    canRedoReview: () => false,
    undoReview: vi.fn(async () => false),
    redoReview: vi.fn(async () => false),
    getUndoButton: () => undoButton,
    getRedoButton: () => redoButton,
    applyHistoryEntry: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("MobilePageHistory", () => {
  it("siembra una sola vez y actualiza los botones", () => {
    const pages = [page()];
    const options = host(pages);
    const history = new MobilePageHistory(options);
    history.seed(pages[0]);
    history.seed(pages[0]);
    history.updateButtons();
    expect(options.undoButton.disabled).toBe(true);

    pages[0].blocks[0].content = "dos";
    history.capture(pages[0]);
    history.updateButtons();
    expect(options.undoButton.disabled).toBe(false);
    expect(options.undoButton.title).toBe("Deshacer cambio");
  });

  it("el repaso del ring tiene prioridad sobre el historial de página", async () => {
    const pages = [page()];
    const options = host(pages, { canUndoReview: () => true, undoReview: vi.fn(async () => true) });
    const history = new MobilePageHistory(options);
    history.seed(pages[0]);
    history.updateButtons();
    expect(options.undoButton.title).toBe("Deshacer último repaso");
    await history.undo();
    expect(options.undoReview).toHaveBeenCalled();
    expect(options.applyHistoryEntry).not.toHaveBeenCalled();
  });

  it("deshace y rehace un cambio de página", async () => {
    const pages = [page()];
    const options = host(pages);
    const history = new MobilePageHistory(options);
    history.seed(pages[0]);
    pages[0].blocks[0].content = "dos";
    history.capture(pages[0]);

    await history.undo();
    expect(options.applyHistoryEntry).toHaveBeenCalledWith(
      pages[0],
      expect.anything(),
      "Cambio deshecho."
    );

    await history.redo();
    expect(options.applyHistoryEntry).toHaveBeenLastCalledWith(
      pages[0],
      expect.anything(),
      "Cambio rehecho."
    );
  });

  it("no actúa mientras está ocupado o en vuelo", async () => {
    const options = host([page()], { isBusy: () => true });
    const history = new MobilePageHistory(options);
    await history.undo();
    expect(options.undoReview).not.toHaveBeenCalled();
    expect(options.setHistoryActionInFlight).not.toHaveBeenCalled();
  });

  it("resetPage y markApplied mantienen el historial al día", () => {
    const pages = [page("uno")];
    const options = host(pages);
    const history = new MobilePageHistory(options);
    history.resetPage(pages[0]);
    pages[0].blocks[0].content = "dos";
    history.markApplied(pages[0]);
    history.updateButtons();
    expect(options.undoButton.disabled).toBe(true);
  });
});
