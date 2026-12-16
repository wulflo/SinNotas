// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, PageData } from "../types";
import type { QueryResult } from "./query-results";
import {
  configureBlockRender,
  renderBlockNode,
  renderMarkdownText,
  type BlockRenderHost,
} from "./block-render";

const page: PageData = { id: "p1", title: "Nota", path: "", blocks: [] };

const host = {
  getCurrentPage: () => page,
  setCurrentPage: vi.fn(),
  getBlocksContainer: () => document.body,
  savePage: vi.fn(async () => {}),
  scheduleSavePage: vi.fn(),
  flushPendingSaves: vi.fn(async () => {}),
  getPages: () => [] as PageData[],
  getPageByTitle: () => undefined,
  getActiveRootPath: () => null,
  renderBlocks: vi.fn(),
  renderMarkdownText: vi.fn(),
  getCursorState: () => null,
  setCursorState: vi.fn(),
  getLastEditorSelection: () => null,
  setLastEditorSelection: vi.fn(),
  readEditorSelection: () => null,
  wikilinksMatchEditor: () => true,
  setContextBlock: vi.fn(),
  setContextImageSource: vi.fn(),
  setContextSelectionRange: vi.fn(),
  setContextSelection: vi.fn(),
  showBlockContextMenu: vi.fn(),
  showBulletContextMenu: vi.fn(),
  showTableContextMenu: vi.fn(),
  resetPointerSelection: vi.fn(),
  setSuppressNextBulletClick: vi.fn(),
  consumeSuppressNextBulletClick: () => false,
  pasteBulletClipboard: vi.fn(async () => {}),
  pasteNativeClipboardImage: vi.fn(async () => false),
  insertClipboardImageFile: vi.fn(async () => {}),
  insertClipboardImageSource: vi.fn(async () => {}),
  clipboardImageFile: () => null,
  clipboardHtmlImageSource: () => null,
  supportedImageExtension: () => null,
  markClipboardImagePaste: vi.fn(),
  markClipboardTextPaste: vi.fn(),
  handleEditorKeyDown: vi.fn(),
  ensureBlockCreatedAt: vi.fn(),
  loadPage: vi.fn(),
  imageBlock: () => document.createElement("img"),
  getStandaloneMarkdownImage: () => null,
  imageBlockContent: () => "",
  syncBlockTableAlignment: vi.fn(),
  renderSidebar: vi.fn(),
  executeQuery: vi.fn((): QueryResult[] => []),
};

const block = (id: string, overrides: Partial<BlockNode> = {}): BlockNode =>
  ({ id, type: "text", content: `Texto ${id}`, children: [], ...overrides } as BlockNode);

beforeAll(() => {
  configureBlockRender(host as unknown as BlockRenderHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.replaceChildren();
});

describe("render de un bloque", () => {
  it("crea la fila con viñeta, editor y propiedades", () => {
    const parent = document.createElement("div");
    renderBlockNode(block("b1", { content: "Hola\nprop:: 1" }), parent, page);
    const item = parent.querySelector<HTMLElement>(".block-item");
    expect(item?.dataset.id).toBe("b1");
    expect(item?.querySelector(".bullet-dot")).not.toBeNull();
    expect(item?.querySelector(".block-editor")).not.toBeNull();
    expect(item?.querySelector(".block-properties")).not.toBeNull();
  });

  it("renderiza los hijos anidados y los oculta si el bloque está colapsado", () => {
    const parent = document.createElement("div");
    renderBlockNode(
      block("b1", { children: [block("c1"), block("c2")], collapsed: false }),
      parent,
      page
    );
    expect(parent.querySelectorAll(".block-item")).toHaveLength(3);
    expect(parent.querySelector(".block-children")?.classList.contains("is-hidden")).toBe(false);

    const collapsedParent = document.createElement("div");
    renderBlockNode(
      block("b2", { children: [block("c3")], collapsed: true }),
      collapsedParent,
      page
    );
    expect(collapsedParent.querySelector(".block-children")?.classList.contains("is-hidden")).toBe(true);
  });

  it("el clic derecho de la viñeta prepara el menú del bullet", () => {
    const parent = document.createElement("div");
    renderBlockNode(block("b1"), parent, page);
    parent.querySelector(".bullet-dot")?.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })
    );
    expect(host.setContextBlock).toHaveBeenCalledWith("b1", page);
    expect(host.showBulletContextMenu).toHaveBeenCalledWith(30, 40);
  });

  it("renderiza una tabla Markdown con su barra de herramientas", () => {
    const editor = document.createElement("div");
    renderMarkdownText(editor, "| A | B |\n| --- | --- |\n| 1 | 2 |");
    expect(editor.querySelector("table.markdown-block-table")).not.toBeNull();
    expect(editor.querySelectorAll(".table-toolbar-button")).toHaveLength(8);
  });

  it("renderiza una query con enlaces a las notas encontradas", () => {
    host.executeQuery.mockReturnValue([
      { title: "Rust Core", snippet: "Motor Rust" } as QueryResult,
    ]);
    const editor = document.createElement("div");
    renderMarkdownText(editor, "{{query Motor}}");
    expect(editor.querySelector(".query-result-container")).not.toBeNull();
    expect(editor.querySelector(".query-result-link")?.textContent).toBe("Rust Core");
  });
});
