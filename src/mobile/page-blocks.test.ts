// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, PageData } from "../types";
import {
  addBlockAfterBlock,
  applyNoteListNumbering,
  configurePageBlocks,
  renderNoteBlock,
  renderNoteBlockTree,
  type PageBlocksHost,
} from "./page-blocks";

function page(blocks: BlockNode[] = []): PageData {
  return { id: "p1", title: "Nota", path: "", blocks };
}

function block(id: string, content: string, children: BlockNode[] = []): BlockNode {
  return { id, type: "text", content, children } as BlockNode;
}

const host = {
  getPages: vi.fn(() => [] as PageData[]),
  setPages: vi.fn(),
  scheduleSavePage: vi.fn(),
  savePage: vi.fn(async () => {}),
  getPageBlocksContainer: vi.fn(() => document.body),
  openPageEditor: vi.fn(),
  applyPageFormat: vi.fn(),
  getImageSize: vi.fn(() => undefined),
  setImageSize: vi.fn(),
  resolveImageUrl: vi.fn(async () => null),
};

beforeAll(() => {
  configurePageBlocks(host as unknown as PageBlocksHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.replaceChildren();
});

describe("editor de nota Mobile: árbol de bullets", () => {
  it("en la raíz no dibuja la guía de sangría y sí en los hijos", () => {
    const root = document.createElement("div");
    renderNoteBlockTree(root, [block("b1", "Hola")], page(), 0);
    const rootList = root.querySelector("ul.blocks-tree")!;
    expect(rootList.classList.contains("block-children")).toBe(false);

    const nested = document.createElement("ul");
    renderNoteBlockTree(nested, [block("b2", "Hijo")], page(), 1);
    expect(nested.classList.contains("block-children")).toBe(true);
  });

  it("aplica la lista numerada jerárquica al árbol y la quita", () => {
    const blocks = [block("b1", "Uno", [block("b2", "Hijo")]), block("b3", "Dos")];
    const root = document.createElement("div");
    renderNoteBlockTree(root, blocks, page(blocks), 0);

    applyNoteListNumbering(root, blocks, "ordered");
    expect(root.querySelector("ul.blocks-tree")!.classList.contains("is-ordered-list")).toBe(true);
    const dots = [...root.querySelectorAll<HTMLElement>(".bullet-dot")];
    expect(dots.map((dot) => dot.dataset.ordinal)).toEqual(["1", "1.1", "2"]);

    applyNoteListNumbering(root, blocks, "bullets");
    expect(root.querySelector("ul.blocks-tree")!.classList.contains("is-ordered-list")).toBe(false);
    expect(root.querySelector<HTMLElement>(".bullet-dot")!.dataset.ordinal).toBeUndefined();
  });

  it("renderiza un bullet editable y programa el guardado al escribir", () => {
    const wrapper = renderNoteBlock(block("b1", "Hola mundo"), page());
    expect(wrapper.dataset.blockId).toBe("b1");
    const textarea = wrapper.querySelector<HTMLTextAreaElement>("textarea")!;
    textarea.value = "Hola mundo!";
    textarea.dispatchEvent(new Event("input"));
    expect(host.scheduleSavePage).toHaveBeenCalled();
  });

  it("al entrar en edición no deja el bloque entero seleccionado", () => {
    const wrapper = renderNoteBlock(block("b1", "Hola mundo"), page());
    const rendered = wrapper.querySelector<HTMLElement>(".mobile-page-block-render")!;
    const textarea = wrapper.querySelector<HTMLTextAreaElement>("textarea")!;
    textarea.setSelectionRange(0, textarea.value.length);
    rendered.click();
    expect(textarea.selectionStart).toBe(textarea.selectionEnd);
  });

  it("divide con Enter: inserta el resto en el siguiente bullet y guarda", async () => {
    const current = page([block("b1", "Hola mundo")]);
    await addBlockAfterBlock(current, "b1", "Hola", " mundo");
    expect(current.blocks).toHaveLength(2);
    expect(host.savePage).toHaveBeenCalledWith(current);
    expect(host.openPageEditor).toHaveBeenCalledWith(current);
  });

  it("Backspace al inicio borra el bullet vacío y fusiona con el anterior", async () => {
    const current = page([block("b1", "Hola"), block("b2", "")]);
    const wrapper = renderNoteBlock(current.blocks[1], current);
    const textarea = wrapper.querySelector("textarea")!;
    textarea.focus();
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(current.blocks).toHaveLength(1));
    expect(host.savePage).toHaveBeenCalledWith(current);
  });

  it("Suprimir al final absorbe el contenido del siguiente bullet", async () => {
    const current = page([block("b1", "Hola"), block("b2", " mundo")]);
    const wrapper = renderNoteBlock(current.blocks[0], current);
    const textarea = wrapper.querySelector("textarea")!;
    textarea.focus();
    textarea.setSelectionRange(4, 4);
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(current.blocks).toHaveLength(1));
    expect(current.blocks[0].content).toBe("Hola mundo");
  });

  it("Enter en un bullet vacío lo desindenta en vez de crear otro hermano", async () => {
    const child = block("b1", "");
    const current = page([block("p1", "Padre", [child])]);
    const wrapper = renderNoteBlock(child, current);
    const textarea = wrapper.querySelector("textarea")!;
    textarea.focus();
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(current.blocks).toHaveLength(2));
    expect(current.blocks[0].children).toHaveLength(0);
    expect(host.scheduleSavePage).toHaveBeenCalledWith(current);
  });
});
