/**
 * Edición de las celdas de una tabla Markdown del editor: recuerda la última
 * celda enfocada, aplica acciones estructurales a la tabla y formatea la
 * selección de la celda activa. Se extrajo de `desktop.ts`.
 */
import {
  editMarkdownTable,
  editMarkdownTableCell,
  formatTableCellValue,
  type TableEditAction,
  type TableFormatAction,
} from "../editor/markdown-table";
import { findNodeLocation } from "../editor/tree-engine";
import { serializeEditorContent, setVisibleBlockContent } from "../editor/content-editable";
import { getVisibleBlockContent } from "./query-results";
import type { PageData } from "../types";

/** Funciones de `desktop.ts` de las que depende la edición de celdas. */
export interface TableCellsHost {
  getCurrentPage(): PageData;
  getContextPage(): PageData;
  findPageForBlock(blockId: string): PageData | null;
  savePage(page: PageData): void | Promise<void>;
  renderMarkdownText(editor: HTMLElement, content: string): void;
}

let host: TableCellsHost | null = null;

export function configureTableCells(next: TableCellsHost): void {
  host = next;
}

function getHost(): TableCellsHost {
  if (!host) throw new Error("table-cells: falta configureTableCells()");
  return host;
}

/** Última celda enfocada de cada tabla: el toolbar conserva el foco al
 * pulsarlo, así que sin este registro las acciones siempre caerían en la
 * primera. Se indexa por `blockId` (string estable) y no por el elemento
 * `<table>` del DOM, porque `renderMarkdownText()` recrea toda la tabla
 * tras cada edición y un `WeakMap<DOM, DOM>` perdería la referencia. */
const lastFocusedTableInfo = new Map<string, { tableIndex: number; rowIndex: number; colIndex: number }>();

/** Marca la celda como activa y recuerda su posición para el toolbar. */
export function selectTableCell(cell: HTMLTableCellElement): void {
  const table = cell.closest<HTMLTableElement>("table.markdown-block-table");
  const blockItem = cell.closest<HTMLElement>(".block-item");
  const blockId = blockItem?.dataset.id;
  if (!table || !blockId) return;
  const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
  const rowIndex = allRows.indexOf(cell.parentElement as HTMLTableRowElement);
  const colIndex = Number(cell.dataset.colIndex || "0");
  lastFocusedTableInfo.set(blockId, {
    tableIndex: Number(table.dataset.tableIndex || "0"),
    rowIndex,
    colIndex,
  });
  // Selección explícita de la celda: basta con clicarla, sin seleccionar texto.
  table.querySelectorAll<HTMLTableCellElement>(".table-cell.is-selected").forEach((other) => {
    if (other !== cell) other.classList.remove("is-selected");
  });
  cell.classList.add("is-selected");
  const wrapper = table.closest<HTMLElement>(".markdown-table-wrapper");
  document.querySelectorAll<HTMLElement>(".markdown-table-wrapper.is-cell-selected").forEach((other) => {
    if (other !== wrapper) other.classList.remove("is-cell-selected");
  });
  wrapper?.classList.add("is-cell-selected");
}

export function activeTableCell(table: HTMLTableElement): HTMLTableCellElement | null {
  const focused = document.activeElement;
  if (focused instanceof HTMLTableCellElement && table.contains(focused)) return focused;
  // Si no hay foco directo, recuperar la última celda por blockId (sobrevive a
  // que renderMarkdownText recree el DOM de la tabla tras cada edición).
  const blockItem = table.closest<HTMLElement>(".block-item");
  const blockId = blockItem?.dataset.id;
  if (blockId && lastFocusedTableInfo.has(blockId)) {
    const { rowIndex, colIndex } = lastFocusedTableInfo.get(blockId)!;
    const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
    const row = allRows[rowIndex];
    if (row) {
      const cells = row.querySelectorAll<HTMLTableCellElement>(".table-cell");
      return cells[colIndex] ?? null;
    }
  }
  return table.querySelector<HTMLTableCellElement>(".table-cell");
}

export function applyTableEditToBlockTable(table: HTMLTableElement, action: TableEditAction): void {
  const h = getHost();
  const editor = table.closest<HTMLElement>(".block-editor");
  if (!editor) return;
  const blockItem = editor.closest<HTMLElement>(".block-item");
  const blockId = blockItem?.dataset.id;
  const page = h.getCurrentPage();
  const location = blockId ? findNodeLocation(page.blocks, blockId) : null;
  if (!location) return;

  const content = serializeEditorContent(editor);
  const tableIndex = Number(table.dataset.tableIndex || "0");
  const cells = table.querySelectorAll<HTMLTableCellElement>(".table-cell");
  const active = activeTableCell(table);
  const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
  const rowIndex = active?.parentElement
    ? allRows.indexOf(active.parentElement as HTMLTableRowElement)
    : 0;
  const colIndex = active ? Number(active.dataset.colIndex || "0") : 0;

  const next = editMarkdownTable(content, tableIndex, action, rowIndex, colIndex);
  if (next === content || cells.length === 0) return;

  const node = location.parentList[location.index];
  setVisibleBlockContent(node, next);
  void h.savePage(page);
  h.renderMarkdownText(editor, next);

  let targetRow = rowIndex;
  let targetCol = colIndex;
  if (action === "add-row-above") targetRow = rowIndex <= 0 ? 1 : rowIndex;
  else if (action === "add-row-below") targetRow = rowIndex + 1;
  else if (action === "delete-row") targetRow = Math.max(1, rowIndex);
  else if (action === "add-col-left") targetCol = colIndex;
  else if (action === "add-col-right") targetCol = colIndex + 1;
  else if (action === "delete-col") targetCol = Math.max(0, colIndex);
  else if (action === "move-row-up") targetRow = Math.max(1, rowIndex - 1);
  else if (action === "move-row-down") targetRow = rowIndex + 1;
  else if (action === "move-col-left") targetCol = Math.max(0, colIndex - 1);
  else if (action === "move-col-right") targetCol = colIndex + 1;

  const nextTable = editor.querySelectorAll<HTMLTableElement>("table.markdown-block-table")[tableIndex];
  const nextRows = nextTable ? Array.from(nextTable.querySelectorAll<HTMLTableRowElement>("tr")) : [];
  const nextCell =
    nextRows[Math.min(targetRow, nextRows.length - 1)]?.querySelectorAll<HTMLTableCellElement>(".table-cell")[
      Math.min(targetCol, Math.max(0, (nextRows[0]?.querySelectorAll(".table-cell").length || 1) - 1))
    ] ?? null;
  if (nextCell) {
    nextCell.classList.add("is-selected");
    nextCell.closest<HTMLElement>(".markdown-table-wrapper")?.classList.add("is-cell-selected");
    nextCell.focus();
    try {
      const range = document.createRange();
      range.selectNodeContents(nextCell);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    } catch {
      // Ignorar errores de selección en navegadores antiguos.
    }
  }
}

/** Celda seleccionada de un bloque; sobrevive a que renderMarkdownText recree el DOM. */
export function selectedTableCellInfo(
  blockId: string
): { editor: HTMLElement; tableIndex: number; rowIndex: number; colIndex: number } | null {
  const info = lastFocusedTableInfo.get(blockId);
  if (!info) return null;
  const editor = Array.from(document.querySelectorAll<HTMLElement>(".block-editor")).find(
    (candidate) => candidate.closest<HTMLElement>(".block-item")?.dataset.id === blockId
  );
  if (!editor) return null;
  const tables = editor.querySelectorAll<HTMLTableElement>("table.markdown-block-table");
  const tableIndex = Math.min(info.tableIndex, Math.max(0, tables.length - 1));
  const rows = Array.from(tables[tableIndex]?.querySelectorAll<HTMLTableRowElement>("tr") ?? []);
  const cell = rows[info.rowIndex]?.querySelectorAll<HTMLTableCellElement>(".table-cell")[info.colIndex];
  if (!cell) return null;
  return { editor, tableIndex, rowIndex: info.rowIndex, colIndex: info.colIndex };
}

export function focusTableCell(
  editor: HTMLElement,
  tableIndex: number,
  rowIndex: number,
  colIndex: number
): void {
  const table = editor.querySelectorAll<HTMLTableElement>("table.markdown-block-table")[tableIndex];
  const rows = Array.from(table?.querySelectorAll<HTMLTableRowElement>("tr") ?? []);
  const cell = rows[rowIndex]?.querySelectorAll<HTMLTableCellElement>(".table-cell")[colIndex];
  if (!cell) return;
  cell.classList.add("is-selected");
  cell.closest<HTMLElement>(".markdown-table-wrapper")?.classList.add("is-cell-selected");
  cell.focus({ preventScroll: true });
  try {
    const range = document.createRange();
    range.selectNodeContents(cell);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  } catch {
    // Ignorar errores de selección en navegadores antiguos.
  }
}

/** Aplica una edición solo a la celda seleccionada del bloque indicado. */
export function updateSelectedTableCell(blockId: string, edit: (value: string) => string): boolean {
  const h = getHost();
  const selected = selectedTableCellInfo(blockId);
  if (!selected) return false;
  const page = h.getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return false;
  const node = location.parentList[location.index];
  const content = getVisibleBlockContent(node.content);
  const next = editMarkdownTableCell(
    content,
    selected.tableIndex,
    selected.rowIndex,
    selected.colIndex,
    edit
  );
  if (next === content) return true;
  setVisibleBlockContent(node, next);
  void h.savePage(page);
  h.renderMarkdownText(selected.editor, next);
  focusTableCell(selected.editor, selected.tableIndex, selected.rowIndex, selected.colIndex);
  return true;
}

export function formatSelectedTableCell(
  blockId: string,
  format: TableFormatAction,
  start: number,
  end: number
): boolean {
  return updateSelectedTableCell(blockId, (value) =>
    formatTableCellValue(value, format, start, end)
  );
}

let draggedRow: HTMLTableRowElement | null = null;
let draggedColIndex: number | null = null;

function moveTableRow(table: HTMLTableElement, fromIndex: number, toIndex: number): void {
  const tbody = table.querySelector("tbody");
  if (!tbody) return;

  const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>("tr"));
  const fromRow = rows[fromIndex - 1];
  const toRow = rows[toIndex - 1];
  if (!fromRow || !toRow || fromRow === toRow) return;

  if (toIndex < fromIndex) {
    tbody.insertBefore(fromRow, toRow);
  } else {
    tbody.insertBefore(fromRow, toRow.nextSibling);
  }

  updateTableRowIndices(table);
}

function moveTableColumn(table: HTMLTableElement, fromIndex: number, toIndex: number): void {
  const allRows = Array.from(table.querySelectorAll("tr"));

  allRows.forEach((row) => {
    const cells = Array.from(row.querySelectorAll("th, td"));
    if (fromIndex >= cells.length || toIndex >= cells.length) return;

    const cell = cells[fromIndex];
    if (toIndex < fromIndex) {
      row.insertBefore(cell, cells[toIndex]);
    } else {
      row.insertBefore(cell, cells[toIndex + 1]);
    }
  });

  updateTableColIndices(table);
}

function updateTableRowIndices(table: HTMLTableElement): void {
  const thead = table.querySelector("thead");
  const tbody = table.querySelector("tbody");

  if (thead) {
    const headerRow = thead.querySelector("tr");
    if (headerRow) headerRow.dataset.rowIndex = "0";
  }

  if (tbody) {
    Array.from(tbody.querySelectorAll("tr")).forEach((row, index) => {
      row.dataset.rowIndex = String(index + 1);
    });
  }
}

function updateTableColIndices(table: HTMLTableElement): void {
  const allRows = Array.from(table.querySelectorAll("tr"));

  allRows.forEach((row) => {
    const cells = Array.from(row.querySelectorAll<HTMLElement>("th, td"));
    cells.forEach((cell, index) => {
      cell.dataset.colIndex = String(index);
    });
  });
}

export function saveTableChanges(editor: HTMLElement): void {
  const h = getHost();
  const blockItem = editor.closest<HTMLElement>(".block-item");
  if (!blockItem) return;

  const blockId = blockItem.dataset.id;
  if (!blockId) return;

  const page = h.findPageForBlock(blockId);
  if (!page) return;
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;

  const content = serializeEditorContent(editor);
  setVisibleBlockContent(location.parentList[location.index], content);

  void h.savePage(page);
}

/** Cablea el arrastre de filas/columnas de las tablas dentro del editor. */
export function installTableInteraction(editor: HTMLElement): void {
  editor.addEventListener("mousedown", (event) => {
    const rowHandle = event.target instanceof HTMLElement
      ? event.target.closest<HTMLTableRowElement>(".table-row")
      : null;
    // Calcular el desplazamiento respecto a la fila/celda, no al nodo interno
    // que recibió el evento: si el clic cae sobre un <strong>/<span> dentro de
    // la celda, event.offsetX se mide desde ese nodo y el "asa" no responde.
    if (rowHandle && event.clientX - rowHandle.getBoundingClientRect().left < 12) {
      const row = rowHandle;
      draggedRow = row;
      row.style.opacity = "0.5";
      event.preventDefault();
    }

    const colHandle = event.target instanceof HTMLElement
      ? event.target.closest<HTMLTableCellElement>(".table-cell")
      : null;
    if (colHandle && event.clientY - colHandle.getBoundingClientRect().top < 12) {
      draggedColIndex = parseInt(colHandle.dataset.colIndex || "0");
      event.preventDefault();
    }
  });

  editor.addEventListener("mouseup", (event) => {
    if (draggedRow) {
      const targetRow = event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>(".table-row")
        : null;
      if (targetRow && targetRow !== draggedRow) {
        const table = draggedRow.closest<HTMLTableElement>(".markdown-block-table");
        if (table) {
          const fromIndex = parseInt(draggedRow.dataset.rowIndex || "0");
          const toIndex = parseInt(targetRow.dataset.rowIndex || "0");
          moveTableRow(table, fromIndex, toIndex);
          saveTableChanges(editor);
        }
      }
      draggedRow.style.opacity = "1";
      draggedRow = null;
    }

    if (draggedColIndex !== null) {
      const targetCell = event.target instanceof HTMLElement
        ? event.target.closest<HTMLTableCellElement>(".table-cell")
        : null;
      if (targetCell) {
        const table = targetCell.closest<HTMLTableElement>(".markdown-block-table");
        if (table) {
          const toIndex = parseInt(targetCell.dataset.colIndex || "0");
          if (toIndex !== draggedColIndex) {
            moveTableColumn(table, draggedColIndex, toIndex);
            saveTableChanges(editor);
          }
        }
      }
      draggedColIndex = null;
    }
  });
}
