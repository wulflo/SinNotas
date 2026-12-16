// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockNode, PageData } from "../types";
import {
  applyTableEditToBlockTable,
  configureTableCells,
  formatSelectedTableCell,
  installTableInteraction,
  selectTableCell,
  updateSelectedTableCell,
  type TableCellsHost,
} from "./table-cells";

const TABLE = "| A | B |\n| --- | --- |\n| 1 | 2 |";

let page: PageData;
const host = {
  getCurrentPage: vi.fn((): PageData => page),
  getContextPage: vi.fn((): PageData => page),
  findPageForBlock: vi.fn((): PageData | null => page),
  savePage: vi.fn(),
  renderMarkdownText: vi.fn(),
};

function buildEditor(): void {
  document.body.innerHTML = `
    <div class="block-item" data-id="b1">
      <div class="block-editor">
        <div class="markdown-table-wrapper">
          <table class="markdown-block-table" data-table-index="0">
            <thead><tr class="table-row" data-row-index="0">
              <th class="table-cell" data-col-index="0">A</th>
              <th class="table-cell" data-col-index="1">B</th>
            </tr></thead>
            <tbody>
              <tr class="table-row" data-row-index="1"><td class="table-cell" data-col-index="0">1</td><td class="table-cell" data-col-index="1">2</td></tr>
              <tr class="table-row" data-row-index="2"><td class="table-cell" data-col-index="0">3</td><td class="table-cell" data-col-index="1">4</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
}

const cell = (row: number, col: number): HTMLTableCellElement =>
  document.querySelectorAll<HTMLTableRowElement>("tr")[row].querySelectorAll<HTMLTableCellElement>(".table-cell")[col];

beforeAll(() => {
  buildEditor();
  configureTableCells(host as unknown as TableCellsHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  page = {
    id: "p1",
    title: "Nota",
    path: "",
    blocks: [{ id: "b1", type: "text", content: TABLE, children: [] } as BlockNode],
  };
  document.querySelectorAll(".table-cell").forEach((element) => element.classList.remove("is-selected"));
  document.querySelectorAll(".markdown-table-wrapper").forEach((element) => element.classList.remove("is-cell-selected"));
});

describe("edición de celdas de tabla", () => {
  it("recuerda la celda seleccionada y marca la tabla", () => {
    selectTableCell(cell(0, 1));
    expect(cell(0, 1).classList.contains("is-selected")).toBe(true);
    expect(document.querySelector(".markdown-table-wrapper")?.classList.contains("is-cell-selected")).toBe(true);
  });

  it("edita solo la celda seleccionada, guarda y repinta", () => {
    selectTableCell(cell(0, 0));
    expect(updateSelectedTableCell("b1", (value) => `${value}!`)).toBe(true);
    expect(page.blocks[0].content).toContain("| A! | B |");
    expect(host.savePage).toHaveBeenCalledWith(page);
    expect(host.renderMarkdownText).toHaveBeenCalled();
  });

  it("formatea la selección de la celda con markdown-table", () => {
    selectTableCell(cell(0, 0));
    expect(formatSelectedTableCell("b1", "bold", 0, 1)).toBe(true);
    expect(page.blocks[0].content).toContain("| **A** | B |");
  });

  it("aplica acciones estructurales al bloque de la tabla", () => {
    selectTableCell(cell(1, 0));
    applyTableEditToBlockTable(document.querySelector("table")!, "delete-row");
    expect(page.blocks[0].content).not.toBe(TABLE);
    expect(host.savePage).toHaveBeenCalledWith(page);
  });

  it("devuelve false si no hay celda seleccionada", () => {
    document.body.querySelectorAll(".table-cell").forEach((element) => element.classList.remove("is-selected"));
    // Sin registro previo de cell() en un bloque nuevo.
    expect(updateSelectedTableCell("desconocido", (value) => value)).toBe(false);
  });

  it("arrastra una fila, reordena la tabla y guarda el bloque", () => {
    const editor = document.querySelector<HTMLElement>(".block-editor")!;
    installTableInteraction(editor);
    const rows = document.querySelectorAll<HTMLTableRowElement>("tr");
    rows[2].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: 5, clientY: 0 }));
    rows[1].dispatchEvent(new MouseEvent("mouseup", { bubbles: true, clientX: 5, clientY: 0 }));
    expect(host.findPageForBlock).toHaveBeenCalledWith("b1");
    expect(host.savePage).toHaveBeenCalledWith(page);
  });
});
