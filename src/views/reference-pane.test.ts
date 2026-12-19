// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";

/**
 * `GraphView` necesita un canvas 2D real, que happy-dom no implementa. Se
 * sustituye por un doble que registra las llamadas del controlador.
 */
const graphMock = vi.hoisted(() => ({
  instances: [] as Array<{
    onSelect: (title: string) => void;
    updateData: ReturnType<typeof vi.fn>;
    resetView: ReturnType<typeof vi.fn>;
    selectNode: ReturnType<typeof vi.fn>;
    centerOn: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock("./graph-view", () => ({
  GraphView: class {
    updateData = vi.fn();
    resetView = vi.fn();
    selectNode = vi.fn();
    centerOn = vi.fn();
    resize = vi.fn();

    constructor(
      readonly canvasId: string,
      readonly onSelect: (title: string) => void
    ) {
      graphMock.instances.push(this);
    }
  },
}));

import {
  ReferencePaneController,
  type ReferencePaneHost,
  type ReferencePaneOptions,
} from "./reference-pane";

const STORAGE_KEY = "sinnotas-reference-pane";
let mediaMatches = false;

function page(title: string): PageData {
  return { id: `p-${title}`, title, path: `pages/${title}.md`, blocks: [] };
}

function createHost(overrides: Partial<ReferencePaneHost> = {}): ReferencePaneHost {
  return {
    translate: vi.fn((text: string) => text),
    splitViewEnabled: () => true,
    getPages: () => [],
    getCurrentPageTitle: () => null,
    loadPage: vi.fn(),
    buildGraphEdges: vi.fn(async () => null),
    renderSlots: vi.fn(),
    activateGraphTab: vi.fn(),
    refreshScrollNav: vi.fn(),
    ...overrides,
  };
}

function createFixture(
  overrides: { host?: Partial<ReferencePaneHost>; options?: Partial<ReferencePaneOptions> } = {}
) {
  const pane = document.createElement("aside");
  pane.hidden = true;
  const graphSection = document.createElement("section");
  graphSection.hidden = true;
  const splitButton = document.createElement("button");
  const closeButton = document.createElement("button");
  const resizer = document.createElement("div");
  resizer.hidden = true;
  const host = createHost(overrides.host);
  const controller = new ReferencePaneController({
    pane,
    graphSection,
    splitButton,
    closeButton,
    resizer,
    storageKey: STORAGE_KEY,
    stackBreakpoint: 960,
    host,
    ...overrides.options,
  });
  return {
    controller,
    host,
    pane,
    graphSection,
    splitButton,
    closeButton,
    resizer,
  };
}

beforeEach(() => {
  mediaMatches = false;
  localStorage.clear();
  document.body.className = "";
  graphMock.instances.length = 0;
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: mediaMatches,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList
  );
  // Marco de animación síncrono: lo programado se ejecuta en el acto.
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.className = "";
});

describe("ReferencePaneController", () => {
  it("oculta el botón de referencias si la vista dividida no está disponible", () => {
    const { splitButton } = createFixture({ host: { splitViewEnabled: () => false } });
    expect(splitButton.hidden).toBe(true);
  });

  it("open() no hace nada si la vista dividida está desactivada", () => {
    const { controller, pane, resizer, host } = createFixture({
      host: { splitViewEnabled: () => false },
    });
    controller.open("Nota");
    expect(pane.hidden).toBe(true);
    expect(resizer.hidden).toBe(true);
    expect(document.body.classList.contains("editor-split-active")).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(host.renderSlots).not.toHaveBeenCalled();
    expect(host.refreshScrollNav).not.toHaveBeenCalled();
  });

  it("open() no abre si el PDF lateral ya ocupa el costado", () => {
    document.body.classList.add("pdf-editor-split-active");
    const { controller, pane, host } = createFixture();
    controller.open();
    expect(pane.hidden).toBe(true);
    expect(document.body.classList.contains("editor-split-active")).toBe(false);
    expect(host.renderSlots).not.toHaveBeenCalled();
  });

  it("open() monta el panel, pinta ranuras y guarda el flag", () => {
    const { controller, pane, resizer, splitButton, host } = createFixture();
    expect(controller.isOpen()).toBe(false);
    controller.open("Nota");
    expect(controller.isOpen()).toBe(true);
    expect(pane.hidden).toBe(false);
    expect(resizer.hidden).toBe(false);
    expect(splitButton.classList.contains("active")).toBe(true);
    expect(splitButton.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("true");
    expect(host.renderSlots).toHaveBeenCalledWith("Nota");
    expect(host.refreshScrollNav).toHaveBeenCalled();
  });

  it("open() en modo apilado trae el panel a la vista", () => {
    mediaMatches = true;
    const { controller, pane } = createFixture();
    const scrollIntoView = vi.spyOn(pane, "scrollIntoView");
    controller.open();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("close() oculta, quita clases y apaga el flag", () => {
    const { controller, pane, resizer, splitButton, graphSection, closeButton, host } =
      createFixture();
    controller.open();
    graphSection.hidden = false;
    closeButton.click();
    expect(pane.hidden).toBe(true);
    expect(resizer.hidden).toBe(true);
    expect(splitButton.classList.contains("active")).toBe(false);
    expect(splitButton.getAttribute("aria-pressed")).toBe("false");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("false");
    expect(document.body.classList.contains("editor-split-active")).toBe(false);
    expect(graphSection.hidden).toBe(true);
    expect(host.refreshScrollNav).toHaveBeenCalled();
  });

  it("el botón de referencias alterna entre abrir y cerrar", () => {
    const { splitButton, pane, host } = createFixture();
    expect(splitButton.getAttribute("aria-pressed")).toBe("false");
    splitButton.click();
    expect(pane.hidden).toBe(false);
    expect(host.activateGraphTab).toHaveBeenCalled();
    expect(splitButton.getAttribute("aria-pressed")).toBe("true");
    splitButton.click();
    expect(pane.hidden).toBe(true);
    expect(splitButton.getAttribute("aria-pressed")).toBe("false");
  });

  it("showGraph abre el panel y activa la pestaña del grafo", () => {
    const { controller, pane, host } = createFixture();
    controller.showGraph();
    expect(pane.hidden).toBe(false);
    expect(host.activateGraphTab).toHaveBeenCalled();
    expect(host.refreshScrollNav).toHaveBeenCalled();
  });

  it("setGraphActive muestra el grafo y lo dibuja; al desactivarlo descarta el render", async () => {
    const { controller, graphSection } = createFixture();
    controller.setGraphActive(true);
    expect(graphSection.hidden).toBe(false);
    await vi.waitFor(() => expect(graphMock.instances).toHaveLength(1));

    let resolveEdges!: (edges: Map<string, string[]> | null) => void;
    const buildGraphEdges = vi.fn(
      () =>
        new Promise<Map<string, string[]> | null>((resolve) => {
          resolveEdges = resolve;
        })
    );
    const second = createFixture({ host: { buildGraphEdges } });
    second.graphSection.hidden = false;
    const pending = second.controller.renderGraph();
    second.controller.setGraphActive(false);
    resolveEdges(null);
    await pending;
    expect(second.graphSection.hidden).toBe(true);
    expect(graphMock.instances[1].updateData).not.toHaveBeenCalled();
  });

  it("showGraph no hace nada si la vista dividida está desactivada", () => {
    const { controller, pane, graphSection, host } = createFixture({
      host: { splitViewEnabled: () => false },
    });
    controller.showGraph();
    expect(pane.hidden).toBe(true);
    expect(graphSection.hidden).toBe(true);
    expect(host.activateGraphTab).not.toHaveBeenCalled();
    expect(graphMock.instances).toHaveLength(0);
  });

  it("hideGraph oculta la sección y descarta el render en curso", async () => {
    let resolveEdges!: (edges: Map<string, string[]> | null) => void;
    const buildGraphEdges = vi.fn(
      () =>
        new Promise<Map<string, string[]> | null>((resolve) => {
          resolveEdges = resolve;
        })
    );
    const { controller, graphSection } = createFixture({ host: { buildGraphEdges } });
    graphSection.hidden = false;
    const pending = controller.renderGraph();
    expect(graphMock.instances).toHaveLength(1);
    controller.hideGraph();
    resolveEdges(null);
    await pending;
    expect(graphSection.hidden).toBe(true);
    expect(graphMock.instances[0].updateData).not.toHaveBeenCalled();
  });

  it("renderGraph pinta la vecindad de la nota actual y conecta la selección", async () => {
    const pages = [page("A"), page("B"), page("C")];
    const edges = new Map([["A", ["B"]]]);
    const { controller, graphSection, host } = createFixture({
      host: {
        getPages: () => pages,
        getCurrentPageTitle: () => "A",
        buildGraphEdges: vi.fn(async () => edges),
      },
    });
    graphSection.hidden = false;
    await controller.renderGraph();
    const view = graphMock.instances[0];
    expect(view.updateData).toHaveBeenCalledWith([pages[0], pages[1]], edges);
    expect(view.resetView).toHaveBeenCalled();
    expect(view.selectNode).toHaveBeenCalledWith("A");
    expect(view.centerOn).toHaveBeenCalledWith("A");
    expect(view.resize).toHaveBeenCalled();
    view.onSelect("B");
    expect(host.loadPage).toHaveBeenCalledWith("B");
  });

  it("refreshGraphForCurrentPage no redibuja si la nota no cambió", async () => {
    const buildGraphEdges = vi.fn(async () => null);
    const { controller, graphSection } = createFixture({
      host: { getCurrentPageTitle: () => "A", buildGraphEdges },
    });
    graphSection.hidden = false;
    await controller.renderGraph();
    expect(buildGraphEdges).toHaveBeenCalledTimes(1);
    controller.refreshGraphForCurrentPage();
    expect(buildGraphEdges).toHaveBeenCalledTimes(1);
  });

  it("restore() no reabre sin el flag guardado", () => {
    const { controller, pane, graphSection } = createFixture();
    controller.restore();
    expect(pane.hidden).toBe(true);
    expect(graphSection.hidden).toBe(true);
    expect(graphMock.instances).toHaveLength(0);
  });

  it("restore() reabre el panel cuando el flag está activo", () => {
    localStorage.setItem(STORAGE_KEY, "true");
    const { controller, pane, host } = createFixture();
    controller.restore();
    expect(pane.hidden).toBe(false);
    expect(host.renderSlots).toHaveBeenCalled();
  });

  it("restore() no reabre en el editor completo de Android", () => {
    localStorage.setItem(STORAGE_KEY, "true");
    document.body.classList.add("mobile-full-editor");
    const { controller, pane } = createFixture();
    controller.restore();
    expect(pane.hidden).toBe(true);
  });

  it("restore() oculta el botón si la vista dividida ya no está disponible", () => {
    localStorage.setItem(STORAGE_KEY, "true");
    let enabled = true;
    const { controller, splitButton, pane } = createFixture({
      host: { splitViewEnabled: () => enabled },
    });
    enabled = false;
    controller.restore();
    expect(splitButton.hidden).toBe(true);
    expect(pane.hidden).toBe(true);
  });
});
