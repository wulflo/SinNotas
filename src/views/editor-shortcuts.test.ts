// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, CursorState, PageData } from "../types";
import { configureEditorShortcuts, handleEditorKeyDown, type EditorShortcutsHost } from "./editor-shortcuts";

const block = (id: string, content: string): BlockNode =>
  ({ id, type: "text", content, children: [] });

let page: PageData;
let cursorState: CursorState | null = null;
let enterOutdentedBlockId: string | null = null;
let lastValidPageTitle = "";

const host = {
  getCurrentPage: () => page,
  setCurrentPage: (next: PageData) => {
    page = next;
  },
  ensurePageLoaded: vi.fn(async (target: PageData) => target),
  renderEditor: vi.fn(),
  getCursorState: () => cursorState,
  setCursorState: (state: CursorState | null) => {
    cursorState = state;
  },
  getBlocksContainer: () => document.getElementById("blocks-container") as HTMLElement,
  getDocumentHistory: () => ({ seed: vi.fn() }) as never,
  getEnterOutdentedBlockId: () => enterOutdentedBlockId,
  setEnterOutdentedBlockId: (id: string | null) => {
    enterOutdentedBlockId = id;
  },
  getLastValidPageTitle: () => lastValidPageTitle,
  setLastValidPageTitle: (title: string) => {
    lastValidPageTitle = title;
  },
  getNoteFind: () => ({}) as never,
  getNoteScrollNav: () => null,
  getPagePropertiesContainer: () => document.createElement("div"),
  getPageTitleHeading: () => document.getElementById("page-title-heading") as HTMLElement,
  getReferencePaneController: () => ({}) as never,
  propertyValueSuggestions: () => [],
  createBasicCardFromSelection: () => false,
  deleteFlashcardsInSelection: () => false,
  renderBlocks: vi.fn(),
  setHeadbarTitle: vi.fn(),
  savePage: vi.fn(async () => {}),
  getPages: () => [page],
  getPageByTitle: () => page,
};

function focusEditor(id: string, text: string): HTMLElement {
  const editor = document.createElement("div");
  editor.className = "block-editor";
  editor.dataset.id = id;
  editor.contentEditable = "true";
  editor.textContent = text;
  document.getElementById("blocks-container")!.appendChild(editor);
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return editor;
}

const keydown = (key: string, init: KeyboardEventInit = {}): KeyboardEvent =>
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });

beforeAll(() => {
  document.body.innerHTML = `
    <div id="blocks-container"></div>
    <h1 id="page-title-heading"></h1>
    <div id="page-properties-container"></div>
  `;
  configureEditorShortcuts(host as unknown as EditorShortcutsHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  cursorState = null;
  enterOutdentedBlockId = null;
  page = { id: "p1", title: "Nota", path: "", blocks: [block("b1", "Hola")] };
  document.getElementById("blocks-container")!.replaceChildren();
});

describe("atajos del editor", () => {
  it("Enter al final divide el bullet, guarda y repinta", () => {
    const editor = focusEditor("b1", "Hola");
    handleEditorKeyDown(keydown("Enter"), "b1", page, editor);
    expect(page.blocks).toHaveLength(2);
    expect(host.savePage).toHaveBeenCalledWith(page);
    expect(host.renderBlocks).toHaveBeenCalled();
  });

  it("Tab indenta el bullet bajo el hermano anterior", () => {
    page.blocks = [block("b1", "Uno"), block("b2", "Dos")];
    const editor = focusEditor("b2", "Dos");
    handleEditorKeyDown(keydown("Tab"), "b2", page, editor);
    expect(page.blocks).toHaveLength(1);
    expect(page.blocks[0].children.map((child) => child.id)).toEqual(["b2"]);
    expect(host.renderBlocks).toHaveBeenCalled();
  });

  it("Alt+Flecha derecha mueve el bloque al nivel siguiente", () => {
    page.blocks = [block("b1", "Uno"), block("b2", "Dos")];
    const editor = focusEditor("b2", "Dos");
    handleEditorKeyDown(keydown("ArrowRight", { altKey: true }), "b2", page, editor);
    expect(page.blocks[0].children.map((child) => child.id)).toEqual(["b2"]);
    expect(cursorState).toEqual({ blockId: "b2", offset: 3 });
  });
});
