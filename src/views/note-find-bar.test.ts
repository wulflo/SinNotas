// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "../i18n";
import type { BlockNode, PageData } from "../types";
import { initNoteFindBar, scrollRangeIntoView, type NoteFindHost } from "./note-find-bar";

/** Marcado mínimo de `index.html` con los ids que consulta el módulo. */
const BAR_HTML = `
  <div class="note-find-bar" id="note-find-bar" hidden>
    <input class="note-find-input" id="note-find-input" type="search" />
    <span class="note-find-count" id="note-find-count">0/0</span>
    <button id="btn-note-find-prev" type="button"></button>
    <button id="btn-note-find-next" type="button"></button>
    <button id="btn-note-find-close" type="button"></button>
    <input class="note-find-input" id="note-find-replace-input" type="text" />
    <button id="btn-note-find-replace" type="button"></button>
    <button id="btn-note-find-replace-all" type="button"></button>
    <button id="btn-note-find-case" type="button" aria-pressed="false"></button>
    <button id="btn-note-find-word" type="button" aria-pressed="false"></button>
  </div>
  <button id="btn-note-find-open" type="button">Buscar</button>
  <div class="blocks-tree" id="blocks-container"></div>
`;

function block(id: string, content: string, children: BlockNode[] = []): BlockNode {
  return { id, type: "text", content, children };
}

function makePage(blocks: BlockNode[]): PageData {
  return { id: "page-1", title: "Nota de prueba", path: "Nota de prueba.md", blocks };
}

interface HostMocks {
  expandAncestors: ReturnType<typeof vi.fn>;
  renderBlocks: ReturnType<typeof vi.fn>;
  savePage: ReturnType<typeof vi.fn>;
  showToast: ReturnType<typeof vi.fn>;
}

/**
 * Host falso: `renderBlocks` pinta un `.block-item` con su `.block-editor` por
 * bloque, para que la barra pueda localizar y resaltar las coincidencias.
 */
function createHost(page: PageData, overrides: Partial<NoteFindHost> = {}): NoteFindHost & HostMocks {
  const container = document.getElementById("blocks-container") as HTMLElement;
  const render = (): void => {
    container.replaceChildren();
    const walk = (blocks: readonly BlockNode[]): void => {
      for (const node of blocks) {
        const item = document.createElement("div");
        item.className = "block-item";
        item.dataset.id = node.id;
        const editor = document.createElement("div");
        editor.className = "block-editor";
        editor.textContent = node.content;
        item.appendChild(editor);
        container.appendChild(item);
        walk(node.children);
      }
    };
    walk(page.blocks);
  };
  render();

  const host = {
    getPage: () => page,
    getBlocksContainer: () => container,
    isAvailable: () => true,
    expandAncestors: vi.fn(() => false),
    renderBlocks: vi.fn(render),
    savePage: vi.fn(() => Promise.resolve()),
    showToast: vi.fn(),
    ...overrides,
  };
  return host as unknown as NoteFindHost & HostMocks;
}

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function countText(): string {
  return element("note-find-count").textContent ?? "";
}

function setup(host: NoteFindHost) {
  const controller = initNoteFindBar(host);
  const input = element<HTMLInputElement>("note-find-input");
  const replaceInput = element<HTMLInputElement>("note-find-replace-input");
  const replaceButton = element<HTMLButtonElement>("btn-note-find-replace");
  const replaceAllButton = element<HTMLButtonElement>("btn-note-find-replace-all");
  const caseButton = element<HTMLButtonElement>("btn-note-find-case");
  const wordButton = element<HTMLButtonElement>("btn-note-find-word");
  return { controller, input, replaceInput, replaceButton, replaceAllButton, caseButton, wordButton };
}

beforeEach(() => {
  document.body.innerHTML = BAR_HTML;
  // happy-dom puede no exponer CSS.escape/CSS.highlights: el módulo los consulta.
  const scope = globalThis as unknown as { CSS?: { escape?: (value: string) => string } };
  if (!scope.CSS) scope.CSS = { escape: (value) => value };
  else if (typeof scope.CSS.escape !== "function") scope.CSS.escape = (value) => value;
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("initNoteFindBar", () => {
  it("arranca cerrada y no abre si el editor no está disponible", () => {
    const host = createHost(makePage([block("b1", "gato")]), { isAvailable: () => false });
    const { controller } = setup(host);

    expect(controller.isOpen()).toBe(false);
    expect(controller.isAvailable()).toBe(false);
    controller.open();
    expect(controller.isOpen()).toBe(false);
    expect(element<HTMLDivElement>("note-find-bar").hidden).toBe(true);
  });

  it("abre desde el botón, enfoca el input y resalta la primera coincidencia", () => {
    const host = createHost(makePage([block("b1", "El gato duerme"), block("b2", "Otro gato")]));
    const { controller, input, replaceButton, replaceAllButton } = setup(host);
    input.value = "gato";

    element<HTMLButtonElement>("btn-note-find-open").click();

    expect(controller.isOpen()).toBe(true);
    expect(element<HTMLDivElement>("note-find-bar").hidden).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(countText()).toBe("1/2");
    expect(
      document.querySelector('.block-item[data-id="b1"]')?.classList.contains("note-find-current")
    ).toBe(true);
    expect(replaceButton.disabled).toBe(false);
    expect(replaceAllButton.disabled).toBe(false);
  });

  it("precarga el texto seleccionado del editor al abrir", () => {
    const host = createHost(makePage([block("b1", "El gato duerme")]));
    const { controller, input } = setup(host);
    const editor = document.querySelector(".block-editor") as HTMLElement;
    const text = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 3);
    range.setEnd(text, 7); // "gato"
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    controller.open();

    expect(input.value).toBe("gato");
    expect(countText()).toBe("1/1");
  });

  it("busca al escribir con retardo y vuelve a 0/0 al vaciar", () => {
    vi.useFakeTimers();
    const host = createHost(makePage([block("b1", "gato y gato")]));
    const { controller, input, replaceButton } = setup(host);
    controller.open();
    expect(countText()).toBe("0/0");

    input.value = "gato";
    input.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(119);
    expect(countText()).toBe("0/0");
    vi.advanceTimersByTime(1);
    expect(countText()).toBe("1/2");

    input.value = "";
    input.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(120);
    expect(countText()).toBe("0/0");
    expect(replaceButton.disabled).toBe(true);
  });

  it("navega con botones y teclado en circular", () => {
    const host = createHost(makePage([block("b1", "gato uno"), block("b2", "gato dos")]));
    const { controller, input } = setup(host);
    input.value = "gato";
    controller.open();
    expect(countText()).toBe("1/2");

    element<HTMLButtonElement>("btn-note-find-next").click();
    expect(countText()).toBe("2/2");
    element<HTMLButtonElement>("btn-note-find-next").click();
    expect(countText()).toBe("1/2");
    element<HTMLButtonElement>("btn-note-find-prev").click();
    expect(countText()).toBe("2/2");

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(countText()).toBe("1/2");
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true })
    );
    expect(countText()).toBe("2/2");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(countText()).toBe("1/2");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(countText()).toBe("2/2");
  });

  it("alterna mayúsculas y palabra completa", () => {
    const host = createHost(
      makePage([block("b1", "Gato"), block("b2", "gato"), block("b3", "gatos")])
    );
    const { controller, input, caseButton, wordButton } = setup(host);
    input.value = "gato";
    controller.open();
    expect(countText()).toBe("1/3");

    caseButton.click();
    expect(caseButton.getAttribute("aria-pressed")).toBe("true");
    expect(countText()).toBe("1/2"); // "gato" y "gatos", no "Gato"

    caseButton.click();
    expect(caseButton.getAttribute("aria-pressed")).toBe("false");
    expect(countText()).toBe("1/3");

    wordButton.click();
    expect(wordButton.getAttribute("aria-pressed")).toBe("true");
    expect(countText()).toBe("1/2"); // "Gato" y "gato", no "gatos"
  });

  it("reemplaza la coincidencia actual, guarda y avisa", async () => {
    const page = makePage([block("b1", "gato y gato"), block("b2", "gato")]);
    const host = createHost(page);
    const { controller, input, replaceInput, replaceButton } = setup(host);
    input.value = "gato";
    controller.open();
    expect(countText()).toBe("1/3");

    replaceInput.value = "perro";
    replaceButton.click();

    await vi.waitFor(() => expect(host.showToast).toHaveBeenCalled());
    expect(host.savePage).toHaveBeenCalledTimes(1);
    expect(page.blocks[0].content).toBe("perro y gato");
    expect(page.blocks[1].content).toBe("gato");
    expect(host.renderBlocks).toHaveBeenCalled();
    expect(host.showToast).toHaveBeenCalledWith(`${translate("Reemplazos aplicados:")} 1`);
    expect(countText()).toBe("1/2");
  });

  it("reemplaza todas las coincidencias", async () => {
    const page = makePage([block("b1", "gato y gato"), block("b2", "gato")]);
    const host = createHost(page);
    const { controller, input, replaceInput, replaceAllButton, replaceButton } = setup(host);
    input.value = "gato";
    controller.open();

    replaceInput.value = "perro";
    replaceAllButton.click();

    await vi.waitFor(() => expect(host.showToast).toHaveBeenCalled());
    expect(page.blocks[0].content).toBe("perro y perro");
    expect(page.blocks[1].content).toBe("perro");
    expect(host.showToast).toHaveBeenCalledWith(`${translate("Reemplazos aplicados:")} 3`);
    expect(countText()).toBe("0/0");
    expect(replaceButton.disabled).toBe(true);
  });

  it("no reemplaza si no hay coincidencias", () => {
    const host = createHost(makePage([block("b1", "gato")]));
    const { replaceInput, replaceButton, replaceAllButton } = setup(host);
    element<HTMLButtonElement>("btn-note-find-open").click();

    replaceInput.value = "perro";
    replaceButton.click();
    replaceAllButton.click();

    expect(host.savePage).not.toHaveBeenCalled();
    expect(host.showToast).not.toHaveBeenCalled();
  });

  it("avisa si no se puede guardar el reemplazo", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const host = createHost(makePage([block("b1", "gato")]), {
      savePage: vi.fn(() => Promise.reject(new Error("falló el guardado"))),
    });
    const { controller, input, replaceInput, replaceButton } = setup(host);
    input.value = "gato";
    controller.open();
    replaceInput.value = "perro";
    replaceButton.click();

    await vi.waitFor(() => expect(host.showToast).toHaveBeenCalled());
    expect(host.showToast).toHaveBeenCalledWith(
      translate("No se pudieron reemplazar las coincidencias.")
    );
    expect(consoleError).toHaveBeenCalled();
  });

  it("cierra con Escape o con la × y restaura el foco", () => {
    const host = createHost(makePage([block("b1", "gato")]));
    const { controller, input } = setup(host);
    const openButton = element<HTMLButtonElement>("btn-note-find-open");
    openButton.focus();
    expect(document.activeElement).toBe(openButton);

    input.value = "gato";
    controller.open();
    expect(document.activeElement).toBe(input);

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(controller.isOpen()).toBe(false);
    expect(element<HTMLDivElement>("note-find-bar").hidden).toBe(true);
    expect(document.activeElement).toBe(openButton);

    controller.open();
    element<HTMLButtonElement>("btn-note-find-close").click();
    expect(controller.isOpen()).toBe(false);
  });

  it("expande ancestros colapsados y repinta antes de resaltar", () => {
    const page = makePage([block("b1", "gato")]);
    const expandAncestors = vi.fn(() => true);
    const host = createHost(page, { expandAncestors });
    const { controller, input } = setup(host);

    input.value = "gato";
    controller.open();

    expect(expandAncestors).toHaveBeenCalledWith(page, "b1");
    expect(host.renderBlocks).toHaveBeenCalled();
    expect(countText()).toBe("1/1");
  });

  it("refresh repite la búsqueda solo mientras la barra está abierta", () => {
    const host = createHost(makePage([block("b1", "gato")]));
    const { controller, input } = setup(host);
    controller.open();
    expect(countText()).toBe("0/0");

    input.value = "gato";
    controller.refresh();
    expect(countText()).toBe("1/1");

    controller.close(false);
    input.value = "";
    controller.refresh();
    expect(countText()).toBe("0/0"); // cerrada: no re-ejecuta y el contador se limpia
  });

  it("al mostrar una coincidencia con editor visible, no se hace scroll del bloque completo", () => {
    const host = createHost(makePage([block("b1", "El gato duerme")]));
    const scrollSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      writable: true,
      value: scrollSpy,
    });
    const { controller, input } = setup(host);
    input.value = "gato";
    controller.open();
    expect(countText()).toBe("1/1");
    expect(scrollSpy).not.toHaveBeenCalled();
  });
});

describe("scrollRangeIntoView", () => {
  it("centra el rango del match en el contenedor scrolleable", () => {
    const scroller = document.createElement("div");
    const container = document.createElement("div");
    scroller.appendChild(container);
    const original = window.getComputedStyle;
    window.getComputedStyle = ((el: Element) =>
      el === scroller ? { overflowY: "auto" } : { overflowY: "visible" }) as typeof window.getComputedStyle;
    (scroller as unknown as { scrollTo?: unknown }).scrollTo = (options: { top: number }) => {
      scroller.scrollTop = options.top;
    };
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 100 });
    const rect = { top: 500, bottom: 520, height: 20, left: 0, right: 0, width: 0 };
    const range = { getClientRects: () => [rect] } as unknown as Range;
    const scrollerRect = scroller.getBoundingClientRect();
    const expected =
      scroller.scrollTop +
      (rect.top + rect.height / 2) -
      (scrollerRect.top + scrollerRect.height / 2);
    scrollRangeIntoView(container, range, "auto");
    expect(scroller.scrollTop).toBe(expected);
    window.getComputedStyle = original;
  });
});
