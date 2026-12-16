// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "../i18n";
import type { BlockNode, PageData } from "../types";
import { findNodeLocation } from "../editor/tree-engine";
import {
  configureWikilinkAutocomplete,
  handleWikilinkAutocompleteKeyDown,
  handleWikilinkAutocompleteOutsidePointerDown,
  hideWikilinkAutocomplete,
  hideWikilinkAutocompleteForEditor,
  isWikilinkAutocompleteOpen,
  updateWikilinkAutocomplete,
} from "./wikilink-autocomplete";

let mutationVersion = 0;
let caretOffset = 0;

function makePage(title: string): PageData {
  return { id: `id-${title}`, title, path: `${title}.md`, blocks: [] };
}

function makeBlock(id: string, content: string): BlockNode {
  return { id, type: "text", content, children: [] };
}

/** Coloca el caret dentro del nodo de texto del editor (lo exige el módulo). */
function placeCaret(editor: HTMLElement, offset: number): void {
  const text = editor.firstChild;
  if (!(text instanceof Text)) throw new Error("El editor de prueba necesita un nodo de texto");
  const range = document.createRange();
  range.setStart(text, Math.min(offset, text.length));
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function createEditor(content: string): HTMLElement {
  const editor = document.createElement("div");
  editor.className = "block-editor";
  editor.contentEditable = "true";
  editor.textContent = content;
  document.body.appendChild(editor);
  placeCaret(editor, content.length);
  caretOffset = content.length;
  return editor;
}

/** Host falso con todas las dependencias que consulta el autocompletado. */
function createHost(pages: PageData[], targetPage: PageData) {
  mutationVersion += 1;
  const version = mutationVersion;
  return {
    getPages: () => pages,
    getMutationVersion: () => version,
    getPageByTitle: vi.fn((title: string) => pages.find((page) => page.title === title)),
    createPage: vi.fn((title: string) => {
      const created = makePage(title);
      pages.push(created);
      return created;
    }),
    savePage: vi.fn(() => Promise.resolve()),
    serializeEditorContent: vi.fn((editor: HTMLElement) => editor.textContent ?? ""),
    getCaretOffset: vi.fn(() => caretOffset),
    findPageForBlock: vi.fn(() => targetPage),
    findNodeLocation: vi.fn((blocks: BlockNode[], blockId: string) =>
      findNodeLocation(blocks, blockId)
    ),
    setVisibleBlockContent: vi.fn(),
    setCursorState: vi.fn(),
    renderBlocksTree: vi.fn(),
    renderSidebar: vi.fn(),
  };
}

function setup(pages: PageData[], editorContent: string) {
  const block = makeBlock("b1", "nota");
  const targetPage: PageData = { ...makePage("Nota actual"), blocks: [block] };
  const editor = createEditor(editorContent);
  const host = createHost(pages, targetPage);
  configureWikilinkAutocomplete(host);
  return { editor, host, block, targetPage };
}

function menu(): HTMLDivElement {
  return document.querySelector<HTMLDivElement>(".wikilink-autocomplete")!;
}

function options(): HTMLButtonElement[] {
  return [...menu().querySelectorAll<HTMLButtonElement>(".wikilink-autocomplete-option")];
}

beforeEach(() => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  hideWikilinkAutocomplete();
  caretOffset = 0;
});

afterEach(() => {
  hideWikilinkAutocomplete();
  document.querySelectorAll(".block-editor").forEach((editor) => editor.remove());
  vi.restoreAllMocks();
});

describe("updateWikilinkAutocomplete", () => {
  it("detecta [[consulta y lista los títulos coincidentes ordenados", () => {
    const pages = [
      makePage("Zeta"),
      makePage("Rust Core"),
      makePage("Anatomía"),
      makePage("Rustico"),
    ];
    const { editor } = setup(pages, "hola [[ru");
    updateWikilinkAutocomplete(editor, "b1");

    expect(isWikilinkAutocompleteOpen()).toBe(true);
    expect(options().map((option) => option.dataset.title)).toEqual([
      "ru",
      "Rust Core",
      "Rustico",
    ]);
    expect(options()[0].dataset.create).toBe("true");
    expect(options()[1].dataset.create).toBe("false");
    expect(menu().hidden).toBe(false);
  });

  it("limita a 8 títulos y respeta el orden alfabético del índice", () => {
    const pages = Array.from({ length: 10 }, (_, index) =>
      makePage(`Nota ${String(index + 1).padStart(2, "0")}`)
    );
    const { editor } = setup(pages, "[[");
    updateWikilinkAutocomplete(editor, "b1");

    expect(options().map((option) => option.dataset.title)).toEqual([
      "Nota 01",
      "Nota 02",
      "Nota 03",
      "Nota 04",
      "Nota 05",
      "Nota 06",
      "Nota 07",
      "Nota 08",
    ]);
  });

  it("no ofrece crear la nota si la consulta coincide exactamente con un título", () => {
    const { editor } = setup([makePage("Rust Core")], "[[rust core");
    updateWikilinkAutocomplete(editor, "b1");

    expect(options()).toHaveLength(1);
    expect(options()[0].dataset.title).toBe("Rust Core");
    expect(options()[0].dataset.create).toBe("false");
  });

  it("muestra el mensaje vacío cuando la bóveda no tiene notas", () => {
    const { editor } = setup([], "[[");
    updateWikilinkAutocomplete(editor, "b1");

    expect(menu().querySelector(".wikilink-autocomplete-empty")?.textContent).toBe(
      translate("No hay notas coincidentes.")
    );
    expect(options()).toHaveLength(0);
  });

  it("no abre el menú sin un [[ abierto bajo el caret", () => {
    const { editor } = setup([makePage("Rust Core")], "texto normal");
    updateWikilinkAutocomplete(editor, "b1");
    expect(isWikilinkAutocompleteOpen()).toBe(false);

    editor.textContent = "[[Rust Core]] ";
    placeCaret(editor, editor.textContent.length);
    caretOffset = editor.textContent.length;
    updateWikilinkAutocomplete(editor, "b1");
    expect(isWikilinkAutocompleteOpen()).toBe(false);

    editor.textContent = "[[Ru\n";
    placeCaret(editor, editor.textContent.length);
    caretOffset = editor.textContent.length;
    updateWikilinkAutocomplete(editor, "b1");
    expect(isWikilinkAutocompleteOpen()).toBe(false);
  });

  // BUG conocido: el índice de títulos usa toda la bóveda y no excluye la nota
  // actual, así que una nota se sugiere a sí misma en sus propios [[wikilinks]].
  // Este test documenta el comportamiento actual; actualizarlo al corregirlo.
  it("excluye la nota actual de las sugerencias", () => {
    const pages = [makePage("Nota actual"), makePage("Otra nota")];
    const { editor } = setup(pages, "[[nota");
    updateWikilinkAutocomplete(editor, "b1");

    expect(options().map((option) => option.dataset.title)).not.toContain("Nota actual");
  });
});

describe("completar una sugerencia", () => {
  it("inserta el wikilink de una nota existente sin crearla", async () => {
    const pages = [makePage("Rust Core")];
    const { editor, host, block, targetPage } = setup(pages, "[[Ru");
    updateWikilinkAutocomplete(editor, "b1");

    const existing = options().find((option) => option.dataset.create === "false")!;
    existing.click();
    await Promise.resolve();

    expect(host.createPage).not.toHaveBeenCalled();
    expect(host.renderSidebar).not.toHaveBeenCalled();
    expect(host.setVisibleBlockContent).toHaveBeenCalledWith(block, "[[Rust Core]]");
    expect(host.setCursorState).toHaveBeenCalledWith({
      blockId: "b1",
      offset: "[[Rust Core]]".length,
    });
    expect(host.savePage).toHaveBeenCalledWith(targetPage);
    expect(host.renderBlocksTree).toHaveBeenCalledTimes(1);
    expect(isWikilinkAutocompleteOpen()).toBe(false);
  });

  it("crea la nota al pulsar la opción de creación y re-renderiza la barra lateral", async () => {
    const pages: PageData[] = [];
    const { editor, host, block, targetPage } = setup(pages, "[[Nueva");
    updateWikilinkAutocomplete(editor, "b1");

    expect(options()[0].dataset.create).toBe("true");
    options()[0].click();
    await Promise.resolve();

    expect(host.createPage).toHaveBeenCalledWith("Nueva");
    expect(host.renderSidebar).toHaveBeenCalledTimes(1);
    expect(pages.map((page) => page.title)).toContain("Nueva");
    expect(host.setVisibleBlockContent).toHaveBeenCalledWith(block, "[[Nueva]]");
    expect(host.savePage).toHaveBeenCalledWith(targetPage);
    expect(host.renderBlocksTree).toHaveBeenCalledTimes(1);
  });

  it("mueve la selección con las flechas en circular y Enter completa la elegida", async () => {
    const pages = [makePage("Alfa"), makePage("Beta")];
    const { editor, host, block } = setup(pages, "[[a");
    updateWikilinkAutocomplete(editor, "b1");
    expect(options()).toHaveLength(3); // crear "a" + Alfa + Beta

    handleWikilinkAutocompleteKeyDown(
      new KeyboardEvent("keydown", { key: "ArrowDown" }),
      editor
    );
    expect(options()[1].classList.contains("selected")).toBe(true);

    handleWikilinkAutocompleteKeyDown(new KeyboardEvent("keydown", { key: "ArrowUp" }), editor);
    expect(options()[0].classList.contains("selected")).toBe(true);

    handleWikilinkAutocompleteKeyDown(new KeyboardEvent("keydown", { key: "ArrowUp" }), editor);
    expect(options()[2].classList.contains("selected")).toBe(true);
    expect(options()[2].getAttribute("aria-selected")).toBe("true");

    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    expect(handleWikilinkAutocompleteKeyDown(enter, editor)).toBe(true);
    expect(enter.defaultPrevented).toBe(true);
    await Promise.resolve();

    expect(host.setVisibleBlockContent).toHaveBeenCalledWith(block, "[[Beta]]");
    expect(host.setCursorState).toHaveBeenCalledWith({
      blockId: "b1",
      offset: "[[Beta]]".length,
    });
    expect(host.renderBlocksTree).toHaveBeenCalledTimes(1);
  });
});

describe("cierre del menú", () => {
  it("Escape cierra el menú y consume el evento", () => {
    const { editor } = setup([makePage("Alfa")], "[[a");
    updateWikilinkAutocomplete(editor, "b1");

    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    expect(handleWikilinkAutocompleteKeyDown(escape, editor)).toBe(true);
    expect(escape.defaultPrevented).toBe(true);
    expect(isWikilinkAutocompleteOpen()).toBe(false);

    expect(
      handleWikilinkAutocompleteKeyDown(new KeyboardEvent("keydown", { key: "Escape" }), editor)
    ).toBe(false);
  });

  it("cierra al hacer pointerdown fuera y respeta clics dentro del editor o del menú", () => {
    const { editor } = setup([makePage("Alfa")], "[[a");
    updateWikilinkAutocomplete(editor, "b1");

    handleWikilinkAutocompleteOutsidePointerDown(options()[0]);
    expect(isWikilinkAutocompleteOpen()).toBe(true);

    handleWikilinkAutocompleteOutsidePointerDown(editor);
    expect(isWikilinkAutocompleteOpen()).toBe(true);

    handleWikilinkAutocompleteOutsidePointerDown(document.body);
    expect(isWikilinkAutocompleteOpen()).toBe(false);
  });

  it("hideWikilinkAutocompleteForEditor solo cierra el menú de su editor", () => {
    const { editor } = setup([makePage("Alfa")], "[[a");
    updateWikilinkAutocomplete(editor, "b1");
    expect(isWikilinkAutocompleteOpen()).toBe(true);

    const otherEditor = createEditor("[[b");
    hideWikilinkAutocompleteForEditor(otherEditor);
    expect(isWikilinkAutocompleteOpen()).toBe(true);

    hideWikilinkAutocompleteForEditor(editor);
    expect(isWikilinkAutocompleteOpen()).toBe(false);
  });
});
