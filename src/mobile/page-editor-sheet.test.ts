// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import {
  closePageEditor,
  openPageEditor,
  type PageEditorHost,
  type PageEditorRefs,
} from "./page-editor-sheet";
import { LIST_MARKER_STORAGE_KEY } from "../views/list-numbering";

// En happy-dom `import.meta.url` no es file://; se resuelve desde la raíz del repo.
const mobileCss = readFileSync("src/mobile/mobile.css", "utf8");

function setup() {
  const refs: PageEditorRefs = {
    pageSheet: document.createElement("div"),
    pageTitle: document.createElement("input"),
    pageBlocks: document.createElement("div"),
    pageListToggle: document.createElement("button"),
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

  it("alterna bullets y lista numerada desde la cabecera", () => {
    localStorage.clear();
    const { refs, host, page } = setup();
    openPageEditor(page, refs, host);
    expect(refs.pageListToggle.getAttribute("aria-pressed")).toBe("false");

    refs.pageListToggle.click();
    expect(localStorage.getItem(LIST_MARKER_STORAGE_KEY)).toBe("ordered");
    expect(refs.pageListToggle.getAttribute("aria-pressed")).toBe("true");

    refs.pageListToggle.click();
    expect(localStorage.getItem(LIST_MARKER_STORAGE_KEY)).toBe("bullets");
    expect(refs.pageListToggle.getAttribute("aria-pressed")).toBe("false");
  });

  it("la hoja respeta la barra de estado y pinta la lista numerada", () => {
    expect(mobileCss).toMatch(
      /\.mobile-editor-scrim\[data-page-sheet\][^{]*\{[^}]*padding:\s*max\(8px, var\(--mobile-safe-area-top\)\)[^}]*max\(8px, var\(--mobile-safe-area-bottom\)\)/m
    );
    expect(mobileCss).toMatch(
      /\.mobile-page-editor \.blocks-tree\.is-ordered-list \.bullet-dot::after\s*\{[^}]*content:\s*attr\(data-ordinal\)/m
    );
  });

  it("editar un bullet no pinta caja de campo ni al enfocar", () => {
    const rule =
      mobileCss.match(/\.mobile-page-editor \.mobile-page-block-input,[\s\S]*?\}/)?.[0] ?? "";
    expect(rule).toContain("-webkit-appearance: none");
    expect(rule).toContain("background: transparent");
    expect(rule).toContain("box-shadow: none");
  });
});
