// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { configureBulletSelection, getBulletSelection } from "./bullet-selection";
import { configureBoxSelection, type BoxSelectionHost } from "./box-selection";

let root: HTMLElement;

beforeAll(() => {
  document.body.innerHTML = "";
  root = document.createElement("div");
  root.id = "blocks-container";
  document.body.appendChild(root);

  const item = document.createElement("div");
  item.className = "block-item";
  item.dataset.id = "b1";
  Object.defineProperty(item, "offsetParent", { value: root });
  const row = document.createElement("div");
  row.className = "block-row";
  row.getBoundingClientRect = () => ({
    left: 10, top: 10, right: 110, bottom: 30, width: 100, height: 20, x: 10, y: 10,
    toJSON: () => ({}),
  }) as DOMRect;
  item.appendChild(row);
  root.appendChild(item);

  configureBulletSelection({
    getCurrentPage: () => ({ id: "p1", title: "Nota", path: "", blocks: [] }),
    getSelectionPage: () => ({ id: "p1", title: "Nota", path: "", blocks: [] }),
    savePage: vi.fn(async () => {}),
    renderBlocks: vi.fn(),
    getEditorRoots: () => [root],
    serializeBlockSubtree: () => "",
    writeClipboard: vi.fn(async () => {}),
    showToast: vi.fn(),
    getCursorState: () => null,
    setCursorState: vi.fn(),
  });

  configureBoxSelection({
    getBlocksContainer: () => root,
    getCurrentView: () => "editor",
    findScrollableAncestor: () => null,
  } as BoxSelectionHost);
});

describe("selección por caja", () => {
  it("arrastrar desde el fondo del lienzo selecciona los bullets que abarca", () => {
    root.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 0, clientY: 0 }));
    const overlay = document.querySelector<HTMLDivElement>(".bullet-selection-box")!;
    expect(overlay.hidden).toBe(false);
    expect(document.body.classList.contains("is-bullet-selecting")).toBe(true);

    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 50, clientY: 20 }));
    expect(getBulletSelection()).toContain("b1");
  });

  it("soltar el puntero termina el gesto y oculta la caja", () => {
    root.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 0, clientY: 0 }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 50, clientY: 20 }));
    window.dispatchEvent(new PointerEvent("pointerup"));
    const overlay = document.querySelector<HTMLDivElement>(".bullet-selection-box")!;
    expect(overlay.hidden).toBe(true);
    expect(document.body.classList.contains("is-bullet-selecting")).toBe(false);
  });
});
