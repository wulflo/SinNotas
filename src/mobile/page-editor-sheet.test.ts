// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import {
  closePageEditor,
  openPageEditor,
  type PageEditorHost,
  type PageEditorRefs,
} from "./page-editor-sheet";

function setup() {
  const refs: PageEditorRefs = {
    pageSheet: document.createElement("div"),
    pageTitle: document.createElement("input"),
    pageBlocks: document.createElement("div"),
  };
  const host: PageEditorHost = {
    setEditingId: vi.fn(),
    clearImageSizes: vi.fn(),
    renderBlocks: vi.fn(),
    rename: vi.fn(async () => undefined),
    flush: vi.fn(async () => undefined),
    refreshSection: vi.fn(),
    syncOverlayState: vi.fn(),
  };
  const page: PageData = { id: "p-1", title: "Nota", path: "nota.md", blocks: [] };
  return { refs, host, page };
}

describe("hoja del editor de página", () => {
  it("abre con el título y los bloques renderizados", () => {
    const { refs, host, page } = setup();
    openPageEditor(page, refs, host);
    expect(refs.pageTitle.value).toBe("Nota");
    expect(refs.pageSheet.hidden).toBe(false);
    expect(host.setEditingId).toHaveBeenCalledWith("p-1");
    expect(host.renderBlocks).toHaveBeenCalledWith(refs.pageBlocks, page);
    expect(host.syncOverlayState).toHaveBeenCalled();
  });

  it("cierra vaciando pendientes y limpiando el estado", () => {
    const { refs, host } = setup();
    closePageEditor(refs, host);
    expect(host.flush).toHaveBeenCalled();
    expect(refs.pageSheet.hidden).toBe(true);
    expect(host.setEditingId).toHaveBeenCalledWith(null);
    expect(host.clearImageSizes).toHaveBeenCalled();
    expect(host.refreshSection).toHaveBeenCalled();
    expect(host.syncOverlayState).toHaveBeenCalled();
  });
});
