// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, PageData } from "../types";
import { createReferenceSlot, type ReferenceSlotHost } from "./reference-slots";

function block(id: string, content: string): BlockNode {
  return { id, type: "text", content, children: [] };
}

function page(title: string, blocks: BlockNode[] = [], extra: Partial<PageData> = {}): PageData {
  return { id: `id-${title}`, title, path: `${title}.md`, blocks, ...extra };
}

interface HostMocks {
  ensurePageLoaded: ReturnType<typeof vi.fn>;
  renderBlocks: ReturnType<typeof vi.fn>;
  onRemove: ReturnType<typeof vi.fn>;
  onSelect: ReturnType<typeof vi.fn>;
  onReload: ReturnType<typeof vi.fn>;
}

function createHost(
  pages: PageData[],
  overrides: Partial<ReferenceSlotHost> = {}
): ReferenceSlotHost & HostMocks {
  const host = {
    translate: (text: string) => text,
    getPages: () => pages,
    getPageByTitle: (title: string) => pages.find((entry) => entry.title === title),
    displayTitle: (entry: PageData) => entry.title,
    language: () => "es",
    excludeTitle: () => "Nota abierta",
    ensurePageLoaded: vi.fn(() => Promise.resolve()),
    renderBlocks: vi.fn(),
    currentTitleAt: () => undefined,
    isPaneVisible: () => true,
    onRemove: vi.fn(),
    onSelect: vi.fn(),
    onReload: vi.fn(),
    ...overrides,
  };
  return host as unknown as ReferenceSlotHost & HostMocks;
}

/** Deja correr las microtareas de la rehidratación (`void ...then`). */
async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("createReferenceSlot", () => {
  it("pinta cabecera, índice y etiqueta accesible", () => {
    const slot = createReferenceSlot(2, "", createHost([]));

    expect(slot.tagName).toBe("SECTION");
    expect(slot.className).toBe("reference-slot");
    expect(slot.dataset.referenceIndex).toBe("2");
    expect(slot.getAttribute("aria-label")).toBe("Nota de referencia 3");
    expect(slot.querySelector(".reference-slot-header .reference-slot-label")?.textContent).toBe(
      "Referencia 3"
    );
  });

  it("incluye el buscador y la × en la misma fila; la × pide quitar la ranura", () => {
    const onRemove = vi.fn();
    const slot = createReferenceSlot(0, "", createHost([], { onRemove }));

    const input = slot.querySelector(".reference-note-search-input") as HTMLInputElement;
    expect(input.type).toBe("search");
    expect(input.placeholder).toBe("Buscar nota de referencia…");
    expect(input.getAttribute("aria-label")).toBe("Buscar nota de referencia");

    const remove = slot.querySelector(".reference-slot-remove") as HTMLButtonElement;
    expect(remove.textContent).toBe("×");
    expect(remove.title).toBe("Quitar nota de referencia");
    expect(remove.getAttribute("aria-label")).toBe("Quitar nota de referencia");
    expect(remove.closest(".reference-note-search")).not.toBeNull();

    remove.click();
    expect(onRemove).toHaveBeenCalledWith(0);
  });

  it("sin nota elegida muestra el estado vacío y no pinta bloques", () => {
    const host = createHost([]);
    const slot = createReferenceSlot(0, "", host);

    expect(slot.querySelector(".reference-pane-empty")?.textContent).toBe(
      "Busca y elige una nota para verla aquí."
    );
    expect(host.renderBlocks).not.toHaveBeenCalled();
  });

  it("avisa cuando la nota guardada ya no existe", () => {
    const slot = createReferenceSlot(0, "Fantasma", createHost([]));

    expect(slot.querySelector(".reference-pane-empty")?.textContent).toBe(
      "Esta nota ya no existe en la bóveda."
    );
  });

  it("pinta los bloques de la nota elegida en el cuerpo", () => {
    const target = page("Rust", [block("b1", "contenido")]);
    const renderBlocks = vi.fn((container: HTMLElement, _entry: PageData) => {
      const row = document.createElement("div");
      row.className = "block-item";
      row.textContent = "contenido";
      container.appendChild(row);
    });
    const slot = createReferenceSlot(1, "Rust", createHost([target], { renderBlocks }));

    expect(renderBlocks).toHaveBeenCalledTimes(1);
    const [container, rendered] = renderBlocks.mock.calls[0];
    expect(rendered).toBe(target);
    expect(container.className).toBe("reference-page");
    expect(slot.querySelector(".reference-page")).toBe(container);
    expect(slot.querySelector(".reference-pane-empty")).toBeNull();
  });

  it("avisa si la nota elegida no tiene contenido", () => {
    const target = page("Vacía");
    const slot = createReferenceSlot(0, "Vacía", createHost([target]));

    expect(slot.querySelector(".reference-pane-empty")?.textContent).toBe(
      "Esta nota no tiene contenido."
    );
  });

  it("filtra el buscador (sin la nota abierta) y notifica la selección", () => {
    vi.useFakeTimers();
    const pages = [page("Beta"), page("Alpha"), page("Nota abierta")];
    const onSelect = vi.fn();
    const slot = createReferenceSlot(0, "", createHost(pages, { onSelect }));
    document.body.appendChild(slot);

    const input = slot.querySelector(".reference-note-search-input") as HTMLInputElement;
    input.focus();
    const titles = (): Array<string | null | undefined> =>
      [...slot.querySelectorAll(".reference-note-option-title")].map((item) => item.textContent);
    expect(titles()).toEqual(["Alpha", "Beta"]);

    input.value = "bet";
    input.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(120);
    expect(titles()).toEqual(["Beta"]);

    const option = slot.querySelector(".reference-note-option") as HTMLButtonElement;
    option.dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true }));
    expect(onSelect).toHaveBeenCalledWith(0, "Beta");
    expect(input.value).toBe("Beta");
  });

  it("avisa cuando la búsqueda no tiene resultados", () => {
    vi.useFakeTimers();
    const slot = createReferenceSlot(0, "", createHost([page("Alpha")]));
    document.body.appendChild(slot);

    const input = slot.querySelector(".reference-note-search-input") as HTMLInputElement;
    input.focus();
    input.value = "zzz";
    input.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(120);

    expect(slot.querySelector(".reference-note-results-empty")?.textContent).toBe(
      "No hay notas coincidentes."
    );
  });

  it("rehidrata la nota de referencia y recarga si sigue siendo la misma y el panel está visible", async () => {
    const target = page("Rust", [], { blocksLoaded: false });
    const ensurePageLoaded = vi.fn(() => Promise.resolve());
    const onReload = vi.fn();
    createReferenceSlot(
      0,
      "Rust",
      createHost([target], {
        ensurePageLoaded,
        onReload,
        currentTitleAt: () => "Rust",
        isPaneVisible: () => true,
      })
    );

    await flush();
    expect(ensurePageLoaded).toHaveBeenCalledWith(target);
    expect(onReload).toHaveBeenCalled();
  });

  it("no recarga si la ranura cambió de nota o el panel está oculto", async () => {
    const target = page("Rust", [], { blocksLoaded: false });
    const onReload = vi.fn();
    createReferenceSlot(
      0,
      "Rust",
      createHost([target], { onReload, currentTitleAt: () => "Otra", isPaneVisible: () => true })
    );
    await flush();
    expect(onReload).not.toHaveBeenCalled();

    createReferenceSlot(
      0,
      "Rust",
      createHost([target], { onReload, currentTitleAt: () => "Rust", isPaneVisible: () => false })
    );
    await flush();
    expect(onReload).not.toHaveBeenCalled();
  });

  it("registra el error si no se puede cargar la nota de referencia", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const target = page("Rust", [], { blocksLoaded: false });
    createReferenceSlot(
      0,
      "Rust",
      createHost([target], {
        ensurePageLoaded: vi.fn(() => Promise.reject(new Error("falló la carga"))),
      })
    );

    await flush();
    expect(consoleError).toHaveBeenCalled();
  });
});
