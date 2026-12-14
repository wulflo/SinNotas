// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { BlockNode } from "../types";
import {
  getCaretOffset,
  serializeEditorContent,
  serializeEditorNode,
  setCaretOffset,
  setVisibleBlockContent,
} from "./content-editable";

function editorWith(html: string): HTMLElement {
  const editor = document.createElement("div");
  editor.innerHTML = html;
  document.body.appendChild(editor);
  return editor;
}

describe("serialización del editor", () => {
  it("reconstruye el Markdown de formatos y nodos atómicos", () => {
    const editor = editorWith(
      'Hola <strong>mundo</strong> <em>tilde</em> <mark>cloze</mark> <code data-code-source="x">x</code> <span class="wikilink-anchor" data-wikilink-title="Nota">Nota</span>'
    );
    expect(serializeEditorContent(editor)).toBe(
      "Hola **mundo** *tilde* ==cloze== `x` [[Nota]]"
    );
  });

  it("añade saltos entre bloques y omite la UI del editor", () => {
    const editor = editorWith(
      '<div>uno</div><div>dos</div><span data-editor-ui="toolbar">UI</span>'
    );
    expect(serializeEditorContent(editor)).toBe("uno\ndos");
    expect(serializeEditorNode(editor)).toBe("uno\ndos");
  });
});

describe("caret", () => {
  it("lee y coloca el offset dentro de un nodo de texto", () => {
    const editor = editorWith("abcdef");
    const text = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 3);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    expect(getCaretOffset(editor)).toBe(3);
    setCaretOffset(editor, 5);
    expect(getCaretOffset(editor)).toBe(5);
  });
});

describe("setVisibleBlockContent", () => {
  it("conserva el prefijo de tarea y las propiedades", () => {
    const node: BlockNode = {
      id: "b1",
      type: "text",
      content: "TODO comprar #card\ncard-s:: 1",
      children: [],
    };
    setVisibleBlockContent(node, "vender #card");
    expect(node.content).toBe("TODO vender #card\ncard-s:: 1");
  });
});
