// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { BlockNode, Flashcard, PageData } from "../types";
import { CardEditorSheet, type CardEditorHost, type CardEditorRefs } from "./card-editor-sheet";

function refs(): CardEditorRefs {
  const make = <T extends HTMLElement>(tag: string): T => {
    const element = document.createElement(tag) as T;
    document.body.appendChild(element);
    return element;
  };
  return {
    questionField: make("div"),
    textField: make("div"),
    questionInput: make<HTMLTextAreaElement>("textarea"),
    textInput: make<HTMLTextAreaElement>("textarea"),
    childrenField: make("div"),
    cardEditorRows: make("div"),
    editor: make("div"),
  };
}

function setup(): { sheet: CardEditorSheet; elements: CardEditorRefs; block: BlockNode; page: PageData; card: Flashcard } {
  const elements = refs();
  const block: BlockNode = { id: "b-1", type: "text", content: "Pregunta #card", children: [] };
  const page: PageData = { id: "p-1", title: "Nota", path: "nota.md", blocks: [block] };
  const card = {
    id: "fc-basic-p-1-b-1",
    pageTitle: "Nota",
    blockId: "b-1",
    cardType: "basic",
    question: "Pregunta",
    answer: "",
    fsrs: { stability: 1, difficulty: 5, reps: 1, lapses: 0, state: 0 },
    lastIntervalDays: 0,
    easeFactor: 2.5,
  } as Flashcard;
  const host: CardEditorHost = {
    refs: elements,
    root: document.body,
    isBusy: () => false,
    isHistoryActionInFlight: () => false,
    getCurrentCard: () => card,
    findTarget: () => ({ page, block }),
    openOcclusionEditor: vi.fn(),
    syncOverlayState: vi.fn(),
  };
  return { sheet: new CardEditorSheet(host), elements, block, page, card };
}

describe("CardEditorSheet", () => {
  it("abre la hoja con los campos de la tarjeta", () => {
    const { sheet, elements, card } = setup();
    sheet.open();
    expect(sheet.getEditing()).toMatchObject({ cardId: card.id, cardType: "basic" });
    expect(elements.questionInput.value).toBe("Pregunta");
    expect(elements.editor.hidden).toBe(false);
  });

  it("vuelca las filas en una copia del bloque", () => {
    const { sheet, elements, block } = setup();
    sheet.open();
    elements.questionInput.value = "Nueva pregunta";
    sheet.commitRows();
    // En una básica el texto raíz vive en el minieditor: se conserva y la
    // copia no comparte referencia con el bloque original.
    expect(sheet.getBlock()).not.toBe(block);
    expect(sheet.getBlock()?.content).toBe(block.content);
  });

  it("cierra y limpia el estado y el DOM", () => {
    const { sheet, elements } = setup();
    sheet.open();
    sheet.close();
    expect(sheet.getEditing()).toBeNull();
    expect(sheet.getBlock()).toBeNull();
    expect(elements.cardEditorRows.childElementCount).toBe(0);
    expect(elements.editor.hidden).toBe(true);
  });
});
