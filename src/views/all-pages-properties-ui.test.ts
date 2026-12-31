// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import type { AllPagesPropertiesUiHost } from "./all-pages-properties-ui";
import {
  emptyFilterGroup,
  filterTreeLeaves,
  type AllPagesFilterNode,
} from "./all-pages-properties";
import type { AllPagesSavedFilter, AllPagesSavedView } from "./all-pages-view-config";

let ui: typeof import("./all-pages-properties-ui");
let pages: PageData[];
let addPropertyColumn: (key: string) => boolean;
let filterTree: AllPagesFilterNode;
let savedFilters: AllPagesSavedFilter[];
let savedViews: AllPagesSavedView[];
let setFilterTree: ReturnType<typeof vi.fn<(tree: AllPagesFilterNode) => void>>;
let upsertSavedFilter: ReturnType<
  typeof vi.fn<
    (name: string, tree: AllPagesFilterNode, id?: string) => AllPagesSavedFilter
  >
>;
let copyFilterIntoActiveViewOnly: ReturnType<
  typeof vi.fn<(filterId: string, editedTree: AllPagesFilterNode) => void>
>;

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
  savedFilters = [];
  savedViews = [];
  copyFilterIntoActiveViewOnly = vi.fn();
  // El árbol conserva una fila vacía para que el diálogo tenga builder.
  filterTree = {
    kind: "group",
    id: "root",
    logic: "and",
    children: [{ kind: "filter", id: "leaf", key: "", operator: "equals", value: "" }],
  };
  setFilterTree = vi.fn((tree: AllPagesFilterNode) => {
    filterTree = tree;
  });
  upsertSavedFilter = vi.fn(
    (name: string, tree: AllPagesFilterNode, id?: string): AllPagesSavedFilter => ({
      id: id ?? "sf-new",
      name,
      filter: tree,
    })
  );
  const host: AllPagesPropertiesUiHost = {
    getPages: () => pages,
    getPropertyColumns: () => [],
    addPropertyColumn,
    removePropertyColumn: vi.fn(),
    refreshAllPagesView: vi.fn(),
    getFilterTree: () => filterTree,
    setFilterTree,
    getSavedViews: () => savedViews,
    getActiveViewId: () => null,
    selectSavedView: vi.fn(),
    saveCurrentView: vi.fn(),
    saveNewView: vi.fn(),
    deleteSavedView: vi.fn(),
    getSavedFilters: () => savedFilters,
    upsertSavedFilter,
    deleteSavedFilter: vi.fn(),
    copyFilterIntoActiveViewOnly,
    savePageFrontmatter: vi.fn(async () => {}),
    notify: vi.fn(),
  };
  ui.configureAllPagesPropertiesUi(host);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("all-pages-properties-ui", () => {
  it("busca propiedades en el diálogo de filtros y aplica la seleccionada", async () => {
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const input = form.querySelector<HTMLInputElement>("#all-pages-filter-property")!;
    const results = form.querySelector<HTMLDivElement>("#all-pages-filter-property-results")!;
    expect(form.querySelector("#all-pages-filter-property")).toBeInstanceOf(HTMLInputElement);
    expect(results.hidden).toBe(true);

    input.value = "sta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect([...results.querySelectorAll(".all-pages-property-picker-option")]
      .map((option) => option.textContent)).toEqual(["status"]);

    const option = results.querySelector<HTMLButtonElement>(".all-pages-property-picker-option")!;
    const pointerDown = new Event("pointerdown", { bubbles: true, cancelable: true });
    option.dispatchEvent(pointerDown);
    // El foco no debe salir del input antes del click: el `change` prematuro
    // guardaba el prefijo escrito en vez de la propiedad elegida.
    expect(pointerDown.defaultPrevented).toBe(true);
    option.click();
    expect(input.value).toBe("status");
    expect(results.hidden).toBe(true);
    input.dispatchEvent(new Event("change", { bubbles: true }));

    const operator = form.querySelector<HTMLSelectElement>("#all-pages-filter-operator")!;
    operator.value = "is-empty";
    operator.dispatchEvent(new Event("change", { bubbles: true }));
    // Los cambios viven en el borrador: aún no se han escrito en el host.
    expect(setFilterTree).not.toHaveBeenCalled();

    // «Aplicar» (submit) confirma el borrador y lo escribe en el host.
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(setFilterTree).toHaveBeenCalledTimes(1);
    expect(filterTreeLeaves(filterTree)).toEqual([
      { key: "status", operator: "is-empty", value: "" },
    ]);
  });

  it("Cancelar descarta el borrador y no escribe en el host", () => {
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const operator = form.querySelector<HTMLSelectElement>("#all-pages-filter-operator")!;
    operator.value = "contains";
    operator.dispatchEvent(new Event("change", { bubbles: true }));
    expect(setFilterTree).not.toHaveBeenCalled();

    form.querySelector<HTMLButtonElement>(".app-dialog-actions button:not(.btn-primary)")!.click();
    expect(document.querySelector(".all-pages-modal")).toBeNull();

    // Cancelar restaura el estado de apertura: el operador editado no se
    // conserva y el host vuelve a su árbol original (equals).
    const restoredOperator = (
      filterTree as { children?: Array<{ operator?: string }> }
    ).children?.[0]?.operator;
    expect(restoredOperator).toBe("equals");

    // Al reabrir, el árbol del host sigue con el operador original (equals).
    document.getElementById("all-pages-property-filter-button")!.click();
    const reopened = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    expect(
      reopened.querySelector<HTMLSelectElement>("#all-pages-filter-operator")?.value
    ).toBe("equals");
    // Cerrar el diálogo reabierto para no dejar un modal activo entre tests.
    reopened
      .querySelector<HTMLButtonElement>(".app-dialog-actions button:not(.btn-primary)")!
      .click();
    expect(document.querySelector(".all-pages-modal")).toBeNull();
  });

  it("muestra el error de regex en línea y bloquea Aplicar si el patrón es inválido", () => {
    filterTree = {
      kind: "group",
      id: "root",
      logic: "and",
      children: [{ kind: "filter", id: "rx", key: "status", operator: "matches", value: "[" }],
    };
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const error = form.querySelector(".all-pages-filter-regex-error");
    expect(error?.textContent).toBeTruthy();

    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(setFilterTree).not.toHaveBeenCalled();
    // El modal sigue abierto porque la validación falló.
    expect(document.querySelector(".all-pages-modal")).not.toBeNull();
  });

  it("duplica y reordena una condición con sus botones de fila", () => {
    filterTree = {
      kind: "group",
      id: "root",
      logic: "and",
      children: [
        { kind: "filter", id: "a", key: "status", operator: "equals", value: "x" },
        { kind: "filter", id: "b", key: "owner", operator: "equals", value: "y" },
      ],
    };
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const rows = () => [...form.querySelectorAll<HTMLElement>(".all-pages-filter-row")];
    expect(rows()).toHaveLength(2);

    // Duplicar la primera fila.
    const duplicateFirst = rows()[0].querySelector<HTMLButtonElement>(
      ".all-pages-filter-row-actions button[aria-label='Duplicar condición']"
    )!;
    duplicateFirst.click();
    expect(rows()).toHaveLength(3);

    // Mover la última fila (la duplicada queda en la posición 2) arriba.
    const upButtons = () =>
      [...form.querySelectorAll<HTMLButtonElement>(".all-pages-filter-row-actions button[aria-label='Mover arriba']")];
    upButtons()[1].click();
    // El borrador no se escribe hasta Aplicar; al aplicar, el árbol tiene 3 hojas.
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(filterTreeLeaves(filterTree)).toHaveLength(3);
  });

  it("muestra las propiedades por tandas con «Mostrar más»", async () => {
    pages.push(page("many", Array.from({ length: 25 }, (_, index) =>
      `campo-${String(index).padStart(2, "0")}: valor`)));
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const input = form.querySelector<HTMLInputElement>("#all-pages-filter-property")!;
    const results = form.querySelector<HTMLDivElement>("#all-pages-filter-property-results")!;
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 150));

    const options = (): NodeListOf<Element> =>
      results.querySelectorAll(".all-pages-property-picker-option");
    expect(options()).toHaveLength(20);
    const more = results.querySelector<HTMLButtonElement>(".all-pages-property-picker-more")!;
    expect(more).not.toBeNull();
    more.click();
    // 27 claves YAML + las 5 propiedades inmutables del filtro.
    expect(options()).toHaveLength(32);
    expect(results.querySelector(".all-pages-property-picker-more")).toBeNull();
  });

  it("busca propiedades solo al escribir y permite usar una coincidencia", () => {
    document.getElementById("all-pages-add-column")!.click();

    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const input = form.querySelector<HTMLInputElement>("#all-pages-new-property-name")!;
    const suggestions = form.querySelector<HTMLDivElement>("#all-pages-property-suggestions")!;
    expect(input.value).toBe("");
    expect(form.querySelector<HTMLSelectElement>("#all-pages-new-property-type")?.value)
      .toBe("text");
    expect(suggestions.hidden).toBe(true);

    input.value = "sta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect([...suggestions.querySelectorAll("button")].map((button) => button.textContent))
      .toEqual(["status"]);

    suggestions.querySelector<HTMLButtonElement>("button")!.click();
    expect(input.value).toBe("status");
    expect(suggestions.hidden).toBe(true);
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(addPropertyColumn).toHaveBeenCalledWith("status", "text");
  });

  it("permite crear una propiedad nueva sin mostrar sugerencias", () => {
    document.getElementById("all-pages-add-column")!.click();

    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const input = form.querySelector<HTMLInputElement>("#all-pages-new-property-name")!;
    const suggestions = form.querySelector<HTMLDivElement>("#all-pages-property-suggestions")!;
    input.value = "custom-field";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(suggestions.hidden).toBe(true);
    // El tipo elegido en el diálogo viaja al host: checklist = casilla sí/no.
    const type = form.querySelector<HTMLSelectElement>("#all-pages-new-property-type")!;
    type.value = "checklist";
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(addPropertyColumn).toHaveBeenCalledWith("custom-field", "checklist");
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

  it("guarda el árbol actual como filtro nombrado desde la barra lateral", () => {
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const nameInput = form.querySelector<HTMLInputElement>(
      ".all-pages-filters-filter-save input"
    )!;
    nameInput.value = "Solo activos";
    form
      .querySelector<HTMLButtonElement>(".all-pages-filters-side-save-filter")!
      .click();
    expect(upsertSavedFilter).toHaveBeenCalledTimes(1);
    const [name, tree, id] = upsertSavedFilter.mock.calls[0];
    expect(name).toBe("Solo activos");
    expect(id).toBeUndefined();
    expect((tree as AllPagesFilterNode).kind).toBe("group");
  });

  it("carga un filtro guardado en el editor al pulsar su nombre", () => {
    savedFilters = [
      {
        id: "sf-1",
        name: "Estado activo",
        filter: {
          kind: "group",
          id: "g-sf",
          logic: "and",
          children: [
            { kind: "filter", id: "l-sf", key: "status", operator: "equals", value: "activo" },
          ],
        },
      },
    ];
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;
    const openButton = [
      ...form.querySelectorAll<HTMLButtonElement>(".all-pages-filters-side-open"),
    ].find((button) => button.textContent === "Estado activo");
    expect(openButton).toBeTruthy();
    openButton!.click();
    expect(
      form.querySelector<HTMLInputElement>("#all-pages-filter-property")?.value
    ).toBe("status");
  });

  it("pregunta el alcance al guardar un filtro compartido por varias vistas", () => {
    const sharedFilter: AllPagesSavedFilter = {
      id: "sf-shared",
      name: "Compartido",
      filter: {
        kind: "group",
        id: "g-shared",
        logic: "and",
        children: [
          { kind: "filter", id: "l-shared", key: "status", operator: "equals", value: "x" },
        ],
      },
    };
    savedFilters = [sharedFilter];
    savedViews = [
      { id: "v1", name: "V1", filter: emptyFilterGroup(), filterIds: ["sf-shared"] },
      { id: "v2", name: "V2", filter: emptyFilterGroup(), filterIds: ["sf-shared"] },
    ];
    document.getElementById("all-pages-property-filter-button")!.click();
    const form = document.querySelector<HTMLFormElement>(".all-pages-modal")!;

    // Cargar el filtro compartido y pulsar Guardar filtro (sin cambiar el nombre).
    [...form.querySelectorAll<HTMLButtonElement>(".all-pages-filters-side-open")]
      .find((button) => button.textContent === "Compartido")!
      .click();
    form.querySelector<HTMLButtonElement>(".all-pages-filters-side-save-filter")!.click();

    const conflict = form.querySelector<HTMLElement>(".all-pages-filters-conflict");
    expect(conflict?.hidden).toBe(false);

    // «Solo esta vista» desvincula y copia el árbol, sin actualizar el global.
    const onlyButton = [...conflict!.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => /Solo esta vista/.test(b.textContent || "")
    )!;
    onlyButton.click();
    expect(copyFilterIntoActiveViewOnly).toHaveBeenCalledWith(
      "sf-shared",
      expect.any(Object)
    );
    expect(upsertSavedFilter).not.toHaveBeenCalled();

    // Repetir y elegir «Para todas»: actualiza el filtro compartido.
    form.querySelector<HTMLButtonElement>(".all-pages-filters-side-save-filter")!.click();
    const allButton = [
      ...form.querySelectorAll<HTMLButtonElement>(
        ".all-pages-filters-conflict-actions button"
      ),
    ].find((b) => /Para todas las vistas/.test(b.textContent || ""))!;
    allButton.click();
    expect(upsertSavedFilter).toHaveBeenCalledWith(
      "Compartido",
      expect.any(Object),
      "sf-shared"
    );
  });
});
