// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import type { AllPagesPropertiesUiHost } from "./all-pages-properties-ui";

let ui: typeof import("./all-pages-properties-ui");
let pages: PageData[];
let addPropertyColumn: (key: string) => boolean;

const page = (id: string, frontmatter: string[] = []): PageData => ({
  id,
  title: id,
  path: `${id}.md`,
  blocks: [],
  frontmatter,
});

beforeAll(async () => {
  document.body.innerHTML = `
    <button id="all-pages-property-filter-button"></button>
    <div id="all-pages-property-filter-chips"></div>
    <button id="all-pages-add-column"></button>
  `;
  ui = await import("./all-pages-properties-ui");
});

beforeEach(() => {
  document.querySelectorAll(".all-pages-modal-overlay").forEach((overlay) => overlay.remove());
  pages = [
    page("one", ["status: active", "owner: Ana"]),
    page("two"),
    page("three", ["status: paused", "owner: Luis"]),
  ];
  addPropertyColumn = vi.fn(() => true);
  const host: AllPagesPropertiesUiHost = {
    getPages: () => pages,
    getPropertyColumns: () => [],
    addPropertyColumn,
    removePropertyColumn: vi.fn(),
    refreshAllPagesView: vi.fn(),
    getPropertyFilters: () => [],
    getPropertyFilterLogic: () => "and",
    setPropertyFilters: vi.fn(),
    savePageFrontmatter: vi.fn(async () => {}),
    notify: vi.fn(),
  };
  ui.configureAllPagesPropertiesUi(host);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("all-pages-properties-ui", () => {
  it("busca propiedades solo al escribir y permite usar una coincidencia", () => {
    document.getElementById("all-pages-add-column")!.click();

    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const input = form.querySelector<HTMLInputElement>("#all-pages-new-property-name")!;
    const suggestions = form.querySelector<HTMLDivElement>("#all-pages-property-suggestions")!;
    expect(input.value).toBe("");
    expect(form.querySelector("select")).toBeNull();
    expect(suggestions.hidden).toBe(true);

    input.value = "sta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect([...suggestions.querySelectorAll("button")].map((button) => button.textContent))
      .toEqual(["status"]);

    suggestions.querySelector<HTMLButtonElement>("button")!.click();
    expect(input.value).toBe("status");
    expect(suggestions.hidden).toBe(true);
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(addPropertyColumn).toHaveBeenCalledWith("status");
  });

  it("permite crear una propiedad nueva sin mostrar sugerencias", () => {
    document.getElementById("all-pages-add-column")!.click();

    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const input = form.querySelector<HTMLInputElement>("#all-pages-new-property-name")!;
    const suggestions = form.querySelector<HTMLDivElement>("#all-pages-property-suggestions")!;
    input.value = "custom-field";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(suggestions.hidden).toBe(true);
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(addPropertyColumn).toHaveBeenCalledWith("custom-field");
  });

  it("ofrece valores de otras notas para la propiedad editada", () => {
    const emptyCell = ui.createAllPagesPropertyCell(pages[1], "status");
    document.body.appendChild(emptyCell);
    emptyCell.querySelector("button")!.click();

    const input = emptyCell.querySelector<HTMLInputElement>("input")!;
    const suggestions = emptyCell.querySelector<HTMLDivElement>(
      ".all-pages-property-value-suggestions"
    )!;
    expect(input.value).toBe("");
    expect([...suggestions.querySelectorAll("button")].map((option) => option.textContent))
      .toEqual(["active", "paused"]);

    suggestions.querySelector<HTMLButtonElement>("button")!.click();
    expect(input.value).toBe("active");
    expect(suggestions.hidden).toBe(true);
  });

  it("abre las sugerencias hacia arriba cuando la fila final no tiene espacio debajo", () => {
    const container = document.createElement("div");
    container.className = "table-view-container";
    const table = document.createElement("table");
    table.className = "all-pages-table";
    const row = document.createElement("tr");
    const cell = ui.createAllPagesPropertyCell(pages[1], "status");
    row.appendChild(cell);
    table.appendChild(row);
    container.appendChild(table);
    document.body.appendChild(container);

    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      if (this.matches(".table-view-container")) return new DOMRect(0, 0, 400, 400);
      if (this.matches(".all-pages-property-cell-input")) return new DOMRect(0, 350, 200, 32);
      if (this.matches(".all-pages-property-value-suggestions")) {
        return new DOMRect(0, 380, 200, 42);
      }
      return new DOMRect();
    });

    cell.querySelector("button")!.click();

    expect(
      cell.querySelector(".all-pages-property-value-suggestions")?.classList
        .contains("opens-upward")
    ).toBe(true);
  });

  it("precarga el valor propio al editar y no ofrece valores de otras propiedades", () => {
    const existingCell = ui.createAllPagesPropertyCell(pages[0], "status");
    document.body.appendChild(existingCell);
    existingCell.querySelector("button")!.click();
    expect(existingCell.querySelector<HTMLInputElement>("input")!.value).toBe("active");
    expect(
      [...existingCell.querySelectorAll(".all-pages-property-value-suggestion")]
        .map((option) => option.textContent)
    ).toEqual(["paused"]);
  });
});
