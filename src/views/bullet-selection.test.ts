// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, PageData } from "../types";
import {
  clearBulletSelection,
  configureBulletSelection,
  copySelectedBullets,
  deleteSelectedBullets,
  getBulletSelection,
  getBulletSelectionAnchorId,
  selectAllBullets,
  selectBulletRange,
  toggleBulletSelection,
  type BulletSelectionHost,
} from "./bullet-selection";

const block = (id: string): BlockNode =>
  ({ id, type: "text", content: `Texto ${id}`, children: [] });

let page: PageData;
let container: HTMLElement;

const host = {
  getCurrentPage: () => page,
  getSelectionPage: () => page,
  savePage: vi.fn(async () => {}),
  renderBlocks: vi.fn(),
  getEditorRoots: () => [container],
  serializeBlockSubtree: (node: BlockNode) => `- ${node.content}`,
  writeClipboard: vi.fn(async () => {}),
  showToast: vi.fn(),
  getCursorState: () => null,
  setCursorState: vi.fn(),
};

beforeAll(() => {
  container = document.createElement("div");
  container.id = "blocks-container";
  document.body.appendChild(container);
  configureBulletSelection(host as unknown as BulletSelectionHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  page = { id: "p1", title: "Nota", path: "", blocks: [block("a"), block("b"), block("c")] };
  container.innerHTML = ["a", "b", "c"]
    .map((id) => `<div class="block-item" data-id="${id}"><div class="block-row"></div></div>`)
    .join("");
  clearBulletSelection();
});

const item = (id: string): HTMLElement =>
  container.querySelector<HTMLElement>(`[data-id="${id}"]`)!;

describe("selección múltiple de bullets", () => {
  it("selecciona un rango visible y lo marca en el DOM", () => {
    selectBulletRange("a", "b");
    expect(getBulletSelection()).toEqual(["a", "b"]);
    expect(getBulletSelectionAnchorId()).toBe("a");
    expect(item("a").classList.contains("is-selected")).toBe(true);
    expect(item("c").classList.contains("is-selected")).toBe(false);
  });

  it("extiende la selección existente", () => {
    selectBulletRange("a", "a");
    selectBulletRange("c", "c", true);
    expect(getBulletSelection()).toEqual(["a", "c"]);
  });

  it("alterna un bullet con Ctrl/Cmd+clic", () => {
    toggleBulletSelection("b");
    expect(getBulletSelection()).toEqual(["b"]);
    toggleBulletSelection("b");
    expect(getBulletSelection()).toEqual([]);
  });

  it("selecciona todos los bullets visibles", () => {
    selectAllBullets();
    expect(getBulletSelection()).toEqual(["a", "b", "c"]);
  });

  it("copia los bullets seleccionados al portapapeles", async () => {
    selectBulletRange("b", "b");
    expect(await copySelectedBullets()).toBe(true);
    expect(host.writeClipboard).toHaveBeenCalledWith("- Texto b");
  });

  it("borra la selección, mueve el cursor y guarda", async () => {
    selectBulletRange("a", "b");
    await deleteSelectedBullets();
    expect(page.blocks.map((node) => node.id)).toEqual(["c"]);
    expect(getBulletSelection()).toEqual([]);
    expect(host.setCursorState).toHaveBeenCalledWith({ blockId: "c", offset: 0 });
    expect(host.savePage).toHaveBeenCalledWith(page);
    expect(host.renderBlocks).toHaveBeenCalled();
  });
});
