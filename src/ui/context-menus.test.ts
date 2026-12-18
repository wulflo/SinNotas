// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, PageData } from "../types";
import {
  configureContextMenus,
  hideAllContextMenus,
  showBlockContextMenu,
  showBulletContextMenu,
  showSidebarContextMenu,
  type ContextMenusHost,
} from "./context-menus";

const page = {
  id: "p1",
  title: "Nota",
  path: "",
  blocks: [] as BlockNode[],
  createdAt: "",
  updatedAt: "",
} as PageData;

let host: {
  [K in keyof ContextMenusHost]: ContextMenusHost[K] extends (...args: never[]) => unknown
    ? ReturnType<typeof vi.fn>
    : never;
};

function buildMenus(): void {
  document.body.innerHTML = `
    <div class="custom-context-menu" id="custom-context-menu">
      <div class="context-menu-title">Texto</div>
      <div id="context-text-selection" hidden><button id="ctx-text-copy"></button></div>
      <button id="ctx-copy-bullets" hidden><span id="ctx-copy-bullets-label"></span></button>
    </div>
    <div class="custom-context-menu" id="bullet-context-menu">
      <span id="ctx-copy-label"></span>
      <span id="ctx-cut-label"></span>
      <span id="ctx-delete-label"></span>
      <div id="ctx-due-date" hidden><span id="ctx-due-date-value"></span></div>
    </div>
    <div class="custom-context-menu" id="sidebar-context-menu">
      <div id="sctx-open-system"></div>
      <span id="sctx-pin-label"></span>
    </div>
    <div id="ctx-image-occlusion" hidden></div>
  `;
}

beforeAll(() => {
  buildMenus();
  host = {
    getTargetBlockId: vi.fn(() => null),
    getContextPage: vi.fn(() => page),
    getSelectionRange: vi.fn(() => ({ start: 0, end: 0 })),
    setSelectionRange: vi.fn(),
    getImageSource: vi.fn(() => null),
    getSelectedBulletIds: vi.fn(() => []),
    getSelectedContextText: vi.fn(() => null),
    getCurrentPage: vi.fn(() => page),
    onMenusHidden: vi.fn(),
    getTableContextMenu: vi.fn(() => null),
    savePage: vi.fn(),
    renderBlocks: vi.fn(),
    captureHistory: vi.fn(),
    parseTaskDueDate: vi.fn(() => undefined),
    promptTaskDueDate: vi.fn(),
    applyHeading: vi.fn(),
    applyBlockColor: vi.fn(),
    setBlockProperty: vi.fn(),
    ensureBlockCreatedAt: vi.fn(),
    deleteFlashcardsInSelection: vi.fn(() => false),
    serializeBlockSubtree: vi.fn(() => ""),
    copySelectedBullets: vi.fn(),
    deleteSelectedBullets: vi.fn(async () => {}),
    pasteBulletClipboard: vi.fn(async () => {}),
    pasteNativeClipboardImage: vi.fn(async () => false),
    openImagePicker: vi.fn(),
    openImageOcclusionEditor: vi.fn(),
    getBlockEditor: vi.fn(() => null),
    setCaret: vi.fn(),
    setCursorState: vi.fn(),
    writeClipboardText: vi.fn(async () => {}),
    readClipboardText: vi.fn(async () => ""),
    isTauri: vi.fn(() => false),
    sanitizePastedHtmlToMarkdown: vi.fn((html: string) => html),
    getPageById: vi.fn(() => undefined),
    setSidebarContextPage: vi.fn(),
    openTemplatePicker: vi.fn(),
    openCalloutPicker: vi.fn(),
    showToast: vi.fn(),
    runModalBoundary: vi.fn((_name, _fallback, render) => render()),
  };
  configureContextMenus(host as unknown as ContextMenusHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  document.querySelectorAll<HTMLElement>(".custom-context-menu").forEach((menu) => {
    menu.style.display = "none";
    menu.classList.remove("is-menu-closing", "is-menu-opening", "submenus-left");
  });
  document.getElementById("context-text-selection")!.hidden = true;
  document.getElementById("ctx-copy-bullets")!.hidden = true;
  document.getElementById("ctx-image-occlusion")!.hidden = true;
  document.getElementById("ctx-due-date")!.hidden = true;
});

const visible = (id: string): boolean =>
  (document.getElementById(id) as HTMLElement).style.display !== "none";

describe("menús contextuales del editor", () => {
  it("abre el menú de texto con el título de texto y sin sección de imagen", () => {
    host.getSelectedContextText.mockReturnValue(null);
    host.getSelectedBulletIds.mockReturnValue([]);
    host.getImageSource.mockReturnValue(null);

    showBlockContextMenu(20, 30);

    const menu = document.getElementById("custom-context-menu") as HTMLElement;
    expect(menu.style.display).toBe("flex");
    expect(menu.querySelector(".context-menu-title")?.textContent).toBe("Texto");
    expect((document.getElementById("context-text-selection") as HTMLElement).hidden).toBe(true);
    expect((document.getElementById("ctx-copy-bullets") as HTMLElement).hidden).toBe(true);
    expect((document.getElementById("ctx-image-occlusion") as HTMLElement).hidden).toBe(true);
  });

  it("abre el menú sobre una imagen con su título y la acción de oclusión", () => {
    host.getSelectedContextText.mockReturnValue(null);
    host.getImageSource.mockReturnValue("img.png");

    showBlockContextMenu(20, 30);

    const menu = document.getElementById("custom-context-menu") as HTMLElement;
    expect(menu.querySelector(".context-menu-title")?.textContent).toBe("Imagen");
    expect((document.getElementById("ctx-image-occlusion") as HTMLElement).hidden).toBe(false);
  });

  it("muestra copiar bullets si hay selección múltiple sin texto seleccionado", () => {
    host.getSelectedContextText.mockReturnValue(null);
    host.getSelectedBulletIds.mockReturnValue(["a", "b"]);

    showBlockContextMenu(20, 30);

    expect((document.getElementById("ctx-copy-bullets") as HTMLElement).hidden).toBe(false);
  });

  it("adapta las etiquetas del menú de bullet a la selección", () => {
    host.getSelectedBulletIds.mockReturnValue(["a", "b"]);

    showBulletContextMenu(10, 10);

    expect(document.getElementById("ctx-copy-label")?.textContent).toBe("Copiar bullets");
    expect(document.getElementById("ctx-cut-label")?.textContent).toBe("Cortar bullets seleccionados");
    expect(document.getElementById("ctx-delete-label")?.textContent).toBe("Borrar bullets seleccionados");
    expect(visible("bullet-context-menu")).toBe(true);
    expect(host.setSelectionRange).toHaveBeenCalledWith({ start: 0, end: 0 });
  });

  it("muestra la fecha de vencimiento de una tarea en el menú de bullet", () => {
    const task = {
      id: "b1",
      type: "text",
      content: "TODO revisar task-due:: 2026-12-20",
      children: [],
    } as BlockNode;
    host.getTargetBlockId.mockReturnValue("b1");
    host.getContextPage.mockReturnValue({ ...page, blocks: [task] });
    host.parseTaskDueDate.mockReturnValue("2026-12-20");

    showBulletContextMenu(10, 10);

    const dueItem = document.getElementById("ctx-due-date") as HTMLElement;
    expect(dueItem.hidden).toBe(false);
    expect((document.getElementById("ctx-due-date-value") as HTMLElement).textContent).not.toBe("");
  });

  it("oculta los menús y limpia el estado del host", () => {
    showBulletContextMenu(10, 10);
    hideAllContextMenus();
    expect(host.onMenusHidden).toHaveBeenCalledTimes(1);
    expect(document.getElementById("ctx-copy-bullets")!.hidden).toBe(true);
    expect(document.getElementById("ctx-image-occlusion")!.hidden).toBe(true);
  });

  it("en el menú de sidebar fija la etiqueta según el estado y oculta abrir con el sistema fuera de Tauri", () => {
    host.getPageById.mockReturnValue({ ...page, pinned: true });

    showSidebarContextMenu(10, 10, "p1", "Nota");

    expect(document.getElementById("sctx-pin-label")?.textContent).toBe("Desfijar nota");
    expect((document.getElementById("sctx-open-system") as HTMLElement).style.display).toBe("none");
    expect(host.setSidebarContextPage).toHaveBeenCalledWith("p1", "Nota");
    expect(visible("sidebar-context-menu")).toBe(true);
  });
});
