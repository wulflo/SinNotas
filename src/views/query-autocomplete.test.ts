// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, PageData } from "../types";
import { findNodeLocation } from "../editor/tree-engine";
import { configureWikilinkAutocomplete } from "./wikilink-autocomplete";
import {
  configureQueryAutocomplete,
  handleQueryAutocompleteKeyDown,
  handleQueryAutocompleteOutsidePointerDown,
  hideQueryAutocomplete,
  isQueryAutocompleteOpen,
  openQueryStarter,
  updateQueryAutocomplete,
} from "./query-autocomplete";

let mutationVersion = 0;
let caretOffset = 0;

function makePage(title: string, frontmatter: string[] = [], blocks: BlockNode[] = []): PageData {
  return { id: `id-${title}`, title, path: `${title}.md`, blocks, frontmatter };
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

/**
 * Host falso compartido por query y wikilink (las sugerencias de query usan el
 * índice de títulos del autocompletado de wikilinks).
 */
function createHost(pages: PageData[]) {
  mutationVersion += 1;
  const version = mutationVersion;
  const host = {
    getPages: () => pages,
    getMutationVersion: () => version,
    serializeEditorContent: vi.fn((editor: HTMLElement) => editor.textContent ?? ""),
    getCaretOffset: vi.fn(() => caretOffset),
    setCaretOffset: vi.fn((editor: HTMLElement, offset: number) => {
      caretOffset = offset;
      placeCaret(editor, offset);
    }),
    findPageForBlock: vi.fn((blockId: string) => {
      for (const page of pages) {
        if (findNodeLocation(page.blocks, blockId)) return page;
      }
      return null;
    }),
    findNodeLocation: vi.fn((blocks: BlockNode[], blockId: string) =>
      findNodeLocation(blocks, blockId)
    ),
    setVisibleBlockContent: vi.fn(),
    savePage: vi.fn(() => Promise.resolve()),
    renderBlocksTree: vi.fn(),
    getPageByTitle: vi.fn((title: string) => pages.find((page) => page.title === title)),
    createPage: vi.fn((title: string) => {
      const created = makePage(title);
      pages.push(created);
      return created;
    }),
    setCursorState: vi.fn(),
    renderSidebar: vi.fn(),
  };
  configureWikilinkAutocomplete(host);
  configureQueryAutocomplete(host);
  return host;
}

function setup(pages: PageData[], editorContent: string) {
  const editor = createEditor(editorContent);
  const host = createHost(pages);
  return { editor, host };
}

function menu(): HTMLDivElement {
  return document.querySelector<HTMLDivElement>(".query-autocomplete")!;
}

function options(): HTMLButtonElement[] {
  return [...menu().querySelectorAll<HTMLButtonElement>(".wikilink-autocomplete-option")];
}

function searchInput(): HTMLInputElement {
  return menu().querySelector<HTMLInputElement>(".query-autocomplete-search")!;
}

const vault = (): PageData[] => [
  makePage("Rust Core", ["estado: leyendo", "autor: Ana"]),
  makePage("Anatomía", ["estado: hecho"]),
  makePage("Diario 2 dic 2026", ["revisado: no"]),
];

beforeEach(() => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  hideQueryAutocomplete();
  caretOffset = 0;
});

afterEach(() => {
  hideQueryAutocomplete();
  document.querySelectorAll(".block-editor").forEach((editor) => editor.remove());
  document.querySelectorAll(".block-item").forEach((item) => item.remove());
  vi.restoreAllMocks();
});

describe("updateQueryAutocomplete", () => {
  it("sugiere claves de propiedad para el token prop:", () => {
    const { editor } = setup(vault(), "{{query prop:");
    updateQueryAutocomplete(editor, "b1");

    expect(isQueryAutocompleteOpen()).toBe(true);
    expect(options().map((option) => option.dataset.insert)).toEqual([
      "prop:autor=",
      "prop:estado=",
      "prop:revisado=",
    ]);
    expect(options()[0].textContent).toContain("prop: autor");
    expect(searchInput().value).toBe("prop:");
  });

  it("sugiere valores para prop:clave=", () => {
    const { editor } = setup(vault(), "{{query prop:estado=");
    updateQueryAutocomplete(editor, "b1");

    expect(options().map((option) => option.dataset.insert)).toEqual([
      "prop:estado=hecho",
      "prop:estado=leyendo",
    ]);
    expect(
      options().map((option) => option.querySelector(".query-autocomplete-hint")?.textContent)
    ).toEqual(["estado", "estado"]);
    expect(options()[0].textContent).toBe("= hechoestado");
  });

  it("sugiere títulos de la bóveda para link:", () => {
    const { editor } = setup(vault(), "{{query link:ru");
    updateQueryAutocomplete(editor, "b1");

    expect(options().map((option) => option.dataset.insert)).toEqual(["link:Rust Core"]);
  });

  it("prioriza coincidencias por prefijo en el texto libre", () => {
    const pages = [makePage("Estructura"), makePage("Texto"), makePage("Examen")];
    const { editor } = setup(pages, "{{query ex");
    updateQueryAutocomplete(editor, "b1");

    expect(options().map((option) => option.dataset.insert)).toEqual(["Examen", "Texto"]);
  });

  it("limita a 8 sugerencias", () => {
    const pages = Array.from({ length: 12 }, (_, index) =>
      makePage(`Nota ${String(index + 1).padStart(2, "0")}`)
    );
    const { editor } = setup(pages, "{{query nota");
    updateQueryAutocomplete(editor, "b1");

    expect(options()).toHaveLength(8);
    expect(options()[0].dataset.insert).toBe("Nota 01");
  });

  it("filtra las sugerencias desde el buscador del menú", () => {
    const { editor } = setup(vault(), "{{query prop:");
    updateQueryAutocomplete(editor, "b1");

    const search = searchInput();
    search.value = "prop:est";
    search.dispatchEvent(new Event("input"));

    expect(options().map((option) => option.dataset.insert)).toEqual(["prop:estado="]);
  });

  it("no abre el menú si no hay sugerencias", () => {
    const { editor } = setup(vault(), "{{query prop:zzz");
    updateQueryAutocomplete(editor, "b1");

    expect(isQueryAutocompleteOpen()).toBe(false);
  });

  // BUG conocido: con `{{query}}` sin espacio antes de `}}`, el token vacío
  // empieza pegado a `query` y al completar no se añade separador.
  it("separa con un espacio al completar {{query}} sin espacio", () => {
    const { editor } = setup(vault(), "{{query}}");
    caretOffset = "{{query".length;
    updateQueryAutocomplete(editor, "b1");

    const starter = options().find((option) => option.dataset.insert === "prop:");
    expect(starter).toBeDefined();
    starter!.click();

    expect(editor.textContent).toBe("{{query prop:}}");
  });
});

describe("teclado del menú", () => {
  it("flechas mueven la selección y Enter completa la elegida", () => {
    const pages = [makePage("Rust Core"), makePage("Rutina")];
    const { editor, host } = setup(pages, "{{query ru");
    updateQueryAutocomplete(editor, "b1");
    expect(options().length).toBeGreaterThan(1);
    const onInput = vi.fn();
    editor.addEventListener("input", onInput);

    const down = new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true });
    expect(handleQueryAutocompleteKeyDown(down, editor)).toBe(true);
    expect(down.defaultPrevented).toBe(true);
    const selected = options()[1];
    expect(selected.classList.contains("selected")).toBe(true);
    const insert = selected.dataset.insert!;

    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    expect(handleQueryAutocompleteKeyDown(enter, editor)).toBe(true);
    expect(editor.textContent).toBe("{{query " + insert);
    expect(host.setCaretOffset).toHaveBeenCalledWith(
      editor,
      "{{query ".length + insert.length
    );
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it("Escape cierra el menú y consume el evento", () => {
    const { editor } = setup(vault(), "{{query ru");
    updateQueryAutocomplete(editor, "b1");

    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    expect(handleQueryAutocompleteKeyDown(escape, editor)).toBe(true);
    expect(escape.defaultPrevented).toBe(true);
    expect(isQueryAutocompleteOpen()).toBe(false);
  });

  it("Enter en el buscador completa la sugerencia seleccionada", () => {
    const { editor } = setup(vault(), "{{query prop:estado=");
    updateQueryAutocomplete(editor, "b1");

    searchInput().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", cancelable: true })
    );

    expect(editor.textContent).toBe("{{query prop:estado=hecho");
  });
});

describe("cierre y apertura del menú", () => {
  it("cierra al hacer pointerdown fuera y respeta clics dentro del editor", () => {
    const { editor } = setup(vault(), "{{query ru");
    updateQueryAutocomplete(editor, "b1");

    handleQueryAutocompleteOutsidePointerDown(editor);
    expect(isQueryAutocompleteOpen()).toBe(true);

    handleQueryAutocompleteOutsidePointerDown(document.body);
    expect(isQueryAutocompleteOpen()).toBe(false);
  });

  it("openQueryStarter escribe la query, deja el caret dentro y abre el menú", () => {
    const block = makeBlock("b1", "texto");
    const page = makePage("Rust Core", ["estado: leyendo"], [block]);
    const item = document.createElement("div");
    item.className = "block-item";
    item.dataset.id = "b1";
    const editor = document.createElement("div");
    editor.className = "block-editor";
    editor.contentEditable = "true";
    item.appendChild(editor);
    document.body.appendChild(item);
    const host = createHost([page]);

    openQueryStarter("b1", "prop:estado=");

    const raw = "{{query prop:estado=}}";
    expect(host.setVisibleBlockContent).toHaveBeenCalledWith(block, raw);
    expect(host.savePage).toHaveBeenCalledWith(page);
    expect(host.renderBlocksTree).toHaveBeenCalledTimes(1);
    expect(editor.textContent).toBe(raw);
    expect(host.setCaretOffset).toHaveBeenCalledWith(editor, raw.length - 2);
    expect(isQueryAutocompleteOpen()).toBe(true);
    expect(searchInput().value).toBe("prop:estado=");
    expect(document.activeElement).toBe(searchInput());
    expect(options().map((option) => option.dataset.insert)).toEqual([
      "prop:estado=leyendo",
    ]);
  });
});
