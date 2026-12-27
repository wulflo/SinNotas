// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, CursorState, PageData } from "../types";
import { configureEditorShortcuts, handleEditorKeyDown, renderEditor, type EditorShortcutsHost } from "./editor-shortcuts";
import { clearBulletSelection, configureBulletSelection, getBulletSelection } from "./bullet-selection";
import type { BulletSelectionHost } from "./bullet-selection";

vi.mock("./backlinks-panel", () => ({ scheduleRenderBacklinks: vi.fn() }));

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
  getNoteFind: () => ({ refresh: vi.fn() }) as never,
  getNoteScrollNav: () => null,
  getPagePropertiesContainer: () => document.getElementById("page-properties-container") as HTMLElement,
  getPageTitleHeading: () => document.getElementById("page-title-heading") as HTMLElement,
  getReferencePaneController: () => ({ refreshGraphForCurrentPage: vi.fn() }) as never,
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
  configureBulletSelection({
    getCurrentPage: () => page,
    getSelectionPage: () => page,
    savePage: vi.fn(async () => {}),
    renderBlocks: vi.fn(),
    getEditorRoots: () => [],
    serializeBlockSubtree: (node: BlockNode) => `- ${node.content}`,
    writeClipboard: vi.fn(async () => {}),
    showToast: vi.fn(),
    getCursorState: () => null,
    setCursorState: vi.fn(),
  } as unknown as BulletSelectionHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  cursorState = null;
  enterOutdentedBlockId = null;
  page = { id: "p1", title: "Nota", path: "", blocks: [block("b1", "Hola")] };
  document.getElementById("blocks-container")!.replaceChildren();
});

describe("atajos del editor", () => {
  it("Ctrl+A con foco en el editor selecciona todo el contenido del bullet", () => {
    page = { id: "p1", title: "Nota", path: "", blocks: [block("b1", "Hola mundo")] };
    const editor = focusEditor("b1", "Hola mundo");
    window.getSelection()?.removeAllRanges();
    const ev = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
    editor.dispatchEvent(ev);
    handleEditorKeyDown(ev, "b1", page, editor);
    expect(window.getSelection()?.toString()).toBe("Hola mundo");
    window.getSelection()?.removeAllRanges();
  });

  it("Ctrl+E selecciona todos los bullets de la nota", () => {
    page = { id: "p1", title: "Nota", path: "", blocks: [block("b1", "Uno"), block("b2", "Dos")] };
    const editor = focusEditor("b1", "Uno");
    const ev = new KeyboardEvent("keydown", { key: "e", ctrlKey: true, bubbles: true, cancelable: true });
    editor.dispatchEvent(ev);
    handleEditorKeyDown(ev, "b1", page, editor);
    expect(getBulletSelection()).toEqual(["b1", "b2"]);
    clearBulletSelection();
  });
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

describe("panel de propiedades", () => {
  afterEach(() => {
    delete (host as { getPropertyTypes?: unknown }).getPropertyTypes;
    document.getElementById("page-properties-container")!.replaceChildren();
  });

  it("no convierte valores numéricos 0/1 en casillas al repintar el editor", () => {
    page.frontmatter = ["ejercicio: 0", "lectura: 1", "agua: 5", "revisado: yes"];
    renderEditor();
    const container = document.getElementById("page-properties-container")!;
    const keys = [...container.querySelectorAll<HTMLInputElement>(".property-row-key")];
    expect(keys.map((input) => input.value)).toEqual(["ejercicio", "lectura", "agua", "revisado"]);
    const numericValues = [...container.querySelectorAll<HTMLInputElement>(".property-row-value")]
      .map((input) => input.value);
    expect(numericValues).toEqual(["0", "1", "5"]);
    expect(container.querySelectorAll(".property-row-checkbox")).toHaveLength(1);
  });

  it("respeta los hábitos configurados como Número frente a la inferencia", () => {
    page.frontmatter = ["ejercicio: 0", "lectura: 1", "revisado: 1"];
    (host as { getPropertyTypes?: unknown }).getPropertyTypes = () =>
      new Map([
        ["ejercicio", "text"],
        ["lectura", "text"],
        ["revisado", "checkbox"],
      ]);
    renderEditor();
    const container = document.getElementById("page-properties-container")!;
    expect([...container.querySelectorAll<HTMLInputElement>(".property-row-value")]
      .map((input) => input.value)).toEqual(["0", "1"]);
    const checkbox = container.querySelector<HTMLInputElement>(".property-row-checkbox");
    expect(checkbox?.checked).toBe(true);
  });
});
