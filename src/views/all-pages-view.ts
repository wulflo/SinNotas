import type { PageData, ViewType } from "../types";
import { currentLanguage, translate } from "../i18n";
import { createPageIcon } from "./page-icon";
import {
  filterAllPages,
  formatPageDate,
  nextAllPagesSort,
  pageUpdatedMs,
  sortAllPagesMulti,
  type AllPagesSort,
  type AllPagesSortKey,
} from "./all-pages";
import {
  ALL_PAGES_QUICK_FILTERS,
  applyAllPagesQuickFilters,
} from "./all-pages-filters";
import {
  allPagesPropertyColumnId,
  allPagesPropertyKeyFromColumnId,
  reorderAllPagesPropertyColumns,
} from "./all-pages-view-config";
import {
  ALL_PAGES_COLUMNS,
  ALL_PAGES_COLUMN_IDS,
  ALL_PAGES_PROPERTY_MIN_WIDTH,
  ALL_PAGES_TITLE_FIT_MIN,
  persistAllPagesViewConfig,
  readAllPagesViewConfig,
  setAllPagesColumnVisibility,
  type AllPagesColumnId,
  type AllPagesQuickFilterId,
  type AllPagesViewConfig,
} from "./all-pages-view-config";
import {
  applyAllPagesPropertyFilters,
  normalizeAllPagesPropertyFilters,
  type AllPagesPropertyFilter,
  type AllPagesPropertyFilterLogic,
} from "./all-pages-properties";
import {
  createAllPagesPropertyCell,
  configureAllPagesPropertiesUi,
  renderAllPagesPropertyControls,
} from "./all-pages-properties-ui";

/** Funciones de desktop.ts que la tabla «Todas las páginas» necesita. */
export interface AllPagesHost {
  getPages(): PageData[];
  getVersionView(): import("../store/vault").VaultVersionView;
  deletePage(id: string): boolean;
  getView(): ViewType;
  getPage(): PageData;
  loadPage(title: string): Promise<void>;
  pageDisplayTitle(page: PageData): string;
  flashcardPageCreatedMs(page: PageData | undefined): number | null;
  fillFlashcardPagesCreatedTimes(titles: string[]): Promise<boolean>;
  renderFlashcardPagesFilter(scanVault?: boolean): void;
  renderSidebar(): void;
  showSidebarContextMenu(x: number, y: number, pageId: string, pageTitle: string): void;
  confirmAction(message: string, acceptLabel: string): Promise<boolean>;
  savePageFrontmatter(
    pageId: string,
    expectedFrontmatter: string[],
    nextFrontmatter: string[]
  ): Promise<void>;
  notify(message: string): void;
  scaledFontSize(px: number): string;
}

let host!: AllPagesHost;

export function configureAllPagesView(nextHost: AllPagesHost): void {
  host = nextHost;
  configureAllPagesPropertiesUi({
    getPages: nextHost.getPages,
    getVersionView: nextHost.getVersionView,
    getPropertyColumns: () => allPagesViewConfig.propertyColumns,
    addPropertyColumn: (rawKey) => {
      const key = rawKey.trim();
      if (!key || /[\r\n]/.test(key) ||
        allPagesViewConfig.propertyColumns.includes(key)) return false;
      const id = allPagesPropertyColumnId(key);
      allPagesViewConfig.propertyColumns.push(key);
      allPagesColumnWidths[id] = 180;
      allPagesViewConfig.widths = allPagesColumnWidths;
      const order = allPagesViewConfig.columnOrder;
      const insertionIndex = order.indexOf("updated");
      order.splice(insertionIndex < 0 ? order.length : insertionIndex, 0, id);
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
      return true;
    },
    removePropertyColumn: (key) => {
      removeAllPagesPropertyColumn(key);
    },
    refreshAllPagesView: renderAllPagesView,
    getPropertyFilters: () => allPagesViewConfig.propertyFilters,
    getPropertyFilterLogic: () => allPagesViewConfig.propertyFilterLogic,
    setPropertyFilters: (
      filters: AllPagesPropertyFilter[],
      logic: AllPagesPropertyFilterLogic
    ) => {
      allPagesViewConfig.propertyFilters = normalizeAllPagesPropertyFilters(filters);
      allPagesViewConfig.propertyFilterLogic = logic;
      persistAllPagesViewConfig(allPagesViewConfig);
      allPagesCurrentPage = 1;
      renderAllPagesView();
    },
    savePageFrontmatter: nextHost.savePageFrontmatter,
    notify: nextHost.notify,
  });
  renderAllPagesPropertyControls();
}

export function resetAllPagesPage(): void {
  allPagesCurrentPage = 1;
}

document.getElementById("all-pages-prev")?.addEventListener("click", () => {
  if (allPagesCurrentPage > 1) {
    allPagesCurrentPage--;
    renderAllPagesView();
  }
});

document.getElementById("all-pages-next")?.addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(allPagesFiltered.length / ALL_PAGES_PER_PAGE));
  if (allPagesCurrentPage < totalPages) {
    allPagesCurrentPage++;
    renderAllPagesView();
  }
});

const allPagesSearchInput = document.getElementById(
  "all-pages-search"
) as HTMLInputElement | null;
allPagesSearchInput?.addEventListener("input", () => {
  if (allPagesSearchTimer !== null) window.clearTimeout(allPagesSearchTimer);
  // Pequeño debounce para que un vault grande no reordene en cada pulsación.
  allPagesSearchTimer = window.setTimeout(() => {
    allPagesSearchTimer = null;
    allPagesSearchQuery = allPagesSearchInput.value;
    allPagesCurrentPage = 1;
    renderAllPagesView();
    allPagesSearchInput.focus({ preventScroll: true });
  }, 160);
});

const ALL_PAGES_PER_PAGE = 20;
let allPagesCurrentPage = 1;
let allPagesFiltered: PageData[] = [];
let allPagesSearchQuery = "";
let allPagesSearchTimer: number | null = null;

let allPagesViewConfig: AllPagesViewConfig = readAllPagesViewConfig();
let allPagesColumnWidths: Record<string, number> = allPagesViewConfig.widths;
let allPagesRenderedWidths: Record<string, number> = { ...allPagesColumnWidths };
/** Tras el primer arrastre/tecla se respetan los anchos exactos. El reparto
 *  que rellena el ancho visible solo se aplica antes de que el usuario toque
 *  ninguna columna; si no, la columna arrastrada "rebota" al soltarla. */
let allPagesWidthsArePrecise = false;

function enablePreciseAllPagesWidths(): void {
  if (allPagesWidthsArePrecise) return;
  for (const id of visibleAllPagesColumns()) {
    allPagesColumnWidths[id] = allPagesRenderedWidths[id]
      ?? allPagesColumnWidths[id]
      ?? ALL_PAGES_PROPERTY_MIN_WIDTH;
  }
  allPagesWidthsArePrecise = true;
}

function removeAllPagesPropertyColumn(key: string): void {
  const id = allPagesPropertyColumnId(key);
  allPagesViewConfig.propertyColumns =
    allPagesViewConfig.propertyColumns.filter((column) => column !== key);
  allPagesViewConfig.columnOrder =
    allPagesViewConfig.columnOrder.filter((column) => column !== id);
  allPagesViewConfig.hidden =
    allPagesViewConfig.hidden.filter((column) => column !== id);
  delete allPagesColumnWidths[id];
  allPagesViewConfig.widths = allPagesColumnWidths;
  persistAllPagesViewConfig(allPagesViewConfig);
  renderAllPagesView();
}

function moveAllPagesPropertyColumn(fromKey: string, toKey: string): void {
  if (!reorderAllPagesPropertyColumns(allPagesViewConfig, fromKey, toKey)) return;
  persistAllPagesViewConfig(allPagesViewConfig);
  renderAllPagesView();
}

function isAllPagesColumnId(value: unknown): value is AllPagesColumnId {
  return typeof value === "string" &&
    ((ALL_PAGES_COLUMN_IDS as readonly string[]).includes(value) ||
      value.startsWith("property:") && value.length > "property:".length);
}

function visibleAllPagesColumns(): AllPagesColumnId[] {
  return allPagesViewConfig.columnOrder.filter(
    (id) => !allPagesViewConfig.hidden.includes(id)
  );
}

function minAllPagesWidth(id: AllPagesColumnId): number {
  return ALL_PAGES_COLUMNS.find((column) => column.id === id)?.minWidth
    ?? ALL_PAGES_PROPERTY_MIN_WIDTH;
}

function primaryAllPagesSort(): AllPagesSort {
  return allPagesViewConfig.sort[0] ?? "updated-desc";
}

/** Reordena cabeceras y columnas según la configuración guardada. */
function applyAllPagesColumnLayout(): void {
  const table = document.getElementById("all-pages-table") as HTMLTableElement | null;
  if (!table) return;
  const propertyKeys = new Set(allPagesViewConfig.propertyColumns);
  const colgroup = table.querySelector("colgroup");
  const headRow = table.querySelector("thead tr");
  if (!colgroup || !headRow) return;

  colgroup.querySelectorAll<HTMLTableColElement>("col[data-col]").forEach((col) => {
    const id = col.dataset.col;
    if (!isAllPagesColumnId(id)) return;
    const key = allPagesPropertyKeyFromColumnId(id);
    if (key !== null && !propertyKeys.has(key)) col.remove();
  });
  headRow.querySelectorAll<HTMLTableCellElement>("th[data-col]").forEach((header) => {
    const id = header.dataset.col;
    if (!isAllPagesColumnId(id)) return;
    const key = allPagesPropertyKeyFromColumnId(id);
    if (key !== null && !propertyKeys.has(key)) header.remove();
  });
  allPagesViewConfig.propertyColumns.forEach((key) => {
    const id = allPagesPropertyColumnId(key);
    if (!Array.from(colgroup.querySelectorAll("col[data-col]"))
      .some((col) => (col as HTMLTableColElement).dataset.col === id)) {
      const col = document.createElement("col");
      col.dataset.col = id;
      colgroup.appendChild(col);
    }
    if (!Array.from(headRow.querySelectorAll("th[data-col]"))
      .some((header) => (header as HTMLTableCellElement).dataset.col === id)) {
      const header = document.createElement("th");
      header.dataset.col = id;
      header.className = "all-pages-property-column-header";
      header.draggable = true;
      header.title = `${translate("Arrastra para mover la propiedad")}: ${key}`;
      const label = document.createElement("span");
      label.className = "all-pages-property-column-label";
      label.textContent = key;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "all-pages-property-column-remove";
      remove.textContent = "×";
      remove.title = translate("Quitar columna de la vista");
      remove.setAttribute("aria-label", `${translate("Quitar columna de la vista")}: ${key}`);
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        removeAllPagesPropertyColumn(key);
      });
      const resizer = document.createElement("span");
      resizer.className = "col-resizer";
      resizer.dataset.col = id;
      resizer.setAttribute("role", "separator");
      resizer.setAttribute("aria-orientation", "vertical");
      resizer.tabIndex = 0;
      resizer.setAttribute("aria-label", `${translate("Redimensionar columna")}: ${key}`);
      header.append(label, remove, resizer);
      header.addEventListener("dragstart", (event) => {
        const target = event.target;
        if (target instanceof Element && target.closest(".col-resizer, .all-pages-property-column-remove")) {
          event.preventDefault();
          return;
        }
        if (!event.dataTransfer) return;
        event.dataTransfer.setData("text/plain", id);
        event.dataTransfer.effectAllowed = "move";
        header.classList.add("is-dragging");
      });
      header.addEventListener("dragend", () => {
        header.classList.remove("is-dragging", "is-drop-target");
      });
      header.addEventListener("dragover", (event) => {
        if (!event.dataTransfer?.types.includes("text/plain")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        header.classList.add("is-drop-target");
      });
      header.addEventListener("dragleave", (event) => {
        const relatedTarget = event.relatedTarget;
        if (!(relatedTarget instanceof Node) || !header.contains(relatedTarget)) {
          header.classList.remove("is-drop-target");
        }
      });
      header.addEventListener("drop", (event) => {
        event.preventDefault();
        header.classList.remove("is-drop-target");
        const draggedId = event.dataTransfer?.getData("text/plain");
        if (!isAllPagesColumnId(draggedId)) return;
        const draggedKey = allPagesPropertyKeyFromColumnId(draggedId);
        const targetKey = allPagesPropertyKeyFromColumnId(id);
        if (draggedKey !== null && targetKey !== null) {
          moveAllPagesPropertyColumn(draggedKey, targetKey);
        }
      });
      headRow.appendChild(header);
    }
  });

  const order = allPagesViewConfig.columnOrder;
  const orderedIds = [...order, "add-column"];
  orderedIds.forEach((id) => {
    const col = Array.from(colgroup.querySelectorAll<HTMLTableColElement>("col[data-col]"))
      .find((item) => item.dataset.col === id);
    if (col) {
      col.style.display = allPagesViewConfig.hidden.includes(id as AllPagesColumnId) ? "none" : "";
      colgroup.appendChild(col);
    }
    const header = Array.from(headRow.querySelectorAll<HTMLTableCellElement>("th[data-col]"))
      .find((item) => item.dataset.col === id);
    if (header) {
      header.hidden = allPagesViewConfig.hidden.includes(id as AllPagesColumnId);
      headRow.appendChild(header);
    }
  });
}
applyAllPagesColumnLayout();

const ALL_PAGES_TOGGLEABLE_COLUMNS = [
  { id: "updated", label: "Última Actualización" },
  { id: "actions", label: "Acciones" },
] as const;

function renderAllPagesColumnVisibilityMenu(): void {
  const menu = document.getElementById("all-pages-columns-menu");
  if (!menu) return;
  menu.replaceChildren();
  menu.setAttribute("aria-label", translate("Columnas"));
  ALL_PAGES_TOGGLEABLE_COLUMNS.forEach(({ id, label }) => {
    const row = document.createElement("label");
    row.className = "all-pages-column-toggle";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !allPagesViewConfig.hidden.includes(id);
    checkbox.addEventListener("change", () => {
      if (!setAllPagesColumnVisibility(allPagesViewConfig, id, checkbox.checked)) return;
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    });
    const text = document.createElement("span");
    text.textContent = translate(label);
    row.append(checkbox, text);
    menu.appendChild(row);
  });
}

function setAllPagesColumnMenuOpen(open: boolean): void {
  const button = document.getElementById("all-pages-columns-button");
  const menu = document.getElementById("all-pages-columns-menu");
  if (!button || !menu) return;
  menu.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
}

renderAllPagesColumnVisibilityMenu();

document.getElementById("all-pages-columns-button")?.addEventListener("click", (event) => {
  event.stopPropagation();
  const menu = document.getElementById("all-pages-columns-menu");
  setAllPagesColumnMenuOpen(Boolean(menu?.hidden));
});

document.getElementById("all-pages-columns-menu")?.addEventListener("click", (event) => {
  event.stopPropagation();
});

document.getElementById("all-pages-columns-menu")?.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  setAllPagesColumnMenuOpen(false);
  document.getElementById("all-pages-columns-button")?.focus({ preventScroll: true });
});

document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(".all-pages-columns-control")) return;
  setAllPagesColumnMenuOpen(false);
});

const QUICK_FILTER_ICON_PATHS: Record<AllPagesQuickFilterId, string[]> = {
  journals: ["M5 4.5h14v16H5z", "M8 3v3", "M16 3v3", "M5 9h14", "M8.5 12.5h2", "M13.5 12.5h2", "M8.5 16h2"],
  pinned: ["M8 4h8l-1 5 2.5 2.5v1H6.5v-1L9 9z", "M12 12.5v7"],
  "created-7d": ["M4.5 5.5h15v14h-15z", "M8 3.5v4", "M16 3.5v4", "M4.5 9h15", "M12 12v4", "M10 14h4"],
  "updated-7d": ["M20 11a8 8 0 1 1-2.3-5.7", "M20 4v5h-5", "M12 8v4l2.5 1.5"],
};

function createQuickFilterIcon(id: AllPagesQuickFilterId): SVGSVGElement {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("focusable", "false");
  QUICK_FILTER_ICON_PATHS[id].forEach((data) => {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", data);
    icon.appendChild(path);
  });
  return icon;
}

function renderAllPagesQuickFilters(): void {
  const container = document.getElementById("all-pages-quick-filters");
  if (!container) return;
  container.setAttribute("aria-label", translate("Filtros rápidos"));
  container.replaceChildren();
  ALL_PAGES_QUICK_FILTERS.forEach((filter) => {
    const active = allPagesViewConfig.quickFilters.includes(filter.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `all-pages-quick-filter${active ? " active" : ""}`;
    button.title = translate(filter.label);
    button.setAttribute("aria-label", translate(filter.label));
    button.appendChild(createQuickFilterIcon(filter.id));
    button.setAttribute("aria-pressed", String(active));
    button.addEventListener("click", () => {
      const next = active
        ? allPagesViewConfig.quickFilters.filter((id) => id !== filter.id)
        : [...allPagesViewConfig.quickFilters, filter.id];
      allPagesViewConfig.quickFilters = next;
      persistAllPagesViewConfig(allPagesViewConfig);
      allPagesCurrentPage = 1;
      renderAllPagesQuickFilters();
      renderAllPagesView();
    });
    container.appendChild(button);
  });
}
renderAllPagesQuickFilters();
function allPagesTableAvailableWidth(table: HTMLTableElement): number {
  const container = table.closest<HTMLElement>(".table-view-container");
  if (!container) return 0;
  const style = window.getComputedStyle(container);
  const padding =
    (Number.parseFloat(style.paddingLeft) || 0) +
    (Number.parseFloat(style.paddingRight) || 0);
  return Math.max(0, container.clientWidth - padding);
}

/**
 * Reparte el ancho disponible: primero encoge o estira el título y, solo si
 * hace falta, reduce el resto de columnas hasta sus mínimos. Así el título
 * muestra puntos suspensivos en lugar de empujar la tabla fuera de la vista.
 */
function fittedAllPagesWidths(
  available: number
): Record<string, number> {
  const widths = { ...allPagesColumnWidths };
  if (available <= 0) return widths;
  const ids = visibleAllPagesColumns();
  const total = ids.reduce((sum, id) => sum + widths[id], 0);
  if (total <= available) {
    const extra = available - total;
    // Reparte el sobrante: una parte al título y el resto proporcional a las
    // demas columnas, para no desaprovechar el espacio a la derecha en
    // ventanas anchas.
    widths.title += Math.floor(extra * 0.5);
    const otherIds = ids.filter((id) => id !== "title");
    const otherTotal = otherIds.reduce((sum, id) => sum + widths[id], 0);
    if (otherTotal > 0) {
      const otherExtra = Math.floor(extra * 0.5);
      otherIds.forEach((id) => {
        widths[id] += Math.floor((otherExtra * widths[id]) / otherTotal);
      });
    }
    return widths;
  }

  let overflow = total - available;
  const titleShrink = Math.min(
    overflow,
    widths.title - Math.max(minAllPagesWidth("title"), ALL_PAGES_TITLE_FIT_MIN)
  );
  widths.title -= titleShrink;
  overflow -= titleShrink;

  if (overflow > 0) {
    const otherIds = ids.filter((id) => id !== "title");
    const flexible = otherIds.reduce(
      (sum, id) => sum + (widths[id] - minAllPagesWidth(id)),
      0
    );
    if (flexible > 0) {
      const ratio = Math.min(1, overflow / flexible);
      otherIds.forEach((id) => {
        widths[id] -= (widths[id] - minAllPagesWidth(id)) * ratio;
      });
    }
  }

  ids.forEach((id) => {
    // Redondeo hacia abajo para que la suma nunca supere el ancho disponible
    // por culpa de los decimales (evita una barra de scroll de 1px).
    widths[id] = Math.max(minAllPagesWidth(id), Math.floor(widths[id]));
  });
  return widths;
}

export function applyAllPagesColumnWidths(): void {
  const table = document.getElementById("all-pages-table") as HTMLTableElement | null;
  if (!table) return;
  if (allPagesWidthsArePrecise) {
    const widths: Record<string, number> = {};
    let total = 44;
    for (const id of visibleAllPagesColumns()) {
      const width = Math.max(
        minAllPagesWidth(id),
        Math.min(1200, Math.round(allPagesColumnWidths[id] ?? ALL_PAGES_PROPERTY_MIN_WIDTH))
      );
      widths[id] = width;
      total += width;
    }
    allPagesRenderedWidths = widths;
    // Con table-layout:fixed, un <colgroup> más estrecho que la tabla se
    // estira solo. Fijar el ancho de la tabla al de las columnas evita ese
    // rebote y deja el desplazamiento horizontal al contenedor si hace falta.
    table.style.width = `${total}px`;
  } else {
    const available = Math.max(0, allPagesTableAvailableWidth(table) - 44);
    allPagesRenderedWidths = fittedAllPagesWidths(available);
    table.style.width = "";
  }
  table.querySelectorAll<HTMLTableColElement>("colgroup col[data-col]").forEach((col) => {
    const id = col.dataset.col;
    if (id === "add-column") {
      col.style.width = "44px";
      return;
    }
    if (isAllPagesColumnId(id)) {
      col.style.width = `${allPagesRenderedWidths[id]}px`;
    }
  });
}

function persistAllPagesColumnWidths(): void {
  allPagesViewConfig.widths = { ...allPagesColumnWidths };
  persistAllPagesViewConfig(allPagesViewConfig);
}

/** Actualiza `aria-sort` y el indicador visible de la cabecera activa. */
function syncAllPagesSortHeaders(): void {
  const table = document.getElementById("all-pages-table") as HTMLTableElement | null;
  if (!table) return;
  const primary = primaryAllPagesSort();
  const { key, direction } = {
    key: primary.slice(0, primary.lastIndexOf("-")) as AllPagesSortKey,
    direction: primary.endsWith("-asc") ? "asc" : "desc",
  };
  const priority = (sortKey: string): number =>
    allPagesViewConfig.sort.findIndex((item) => item.startsWith(`${sortKey}-`));
  table.querySelectorAll<HTMLTableCellElement>("th[data-sort-key]").forEach((th) => {
    const active = th.dataset.sortKey === key;
    th.setAttribute("aria-sort", active ? (direction === "asc" ? "ascending" : "descending") : "none");
    const indicator = th.querySelector<HTMLElement>(".sort-indicator");
    if (indicator) {
      const rank = priority(th.dataset.sortKey || "");
      indicator.textContent = !active ? "" : `${direction === "asc" ? "▲" : "▼"}${rank > 0 ? rank + 1 : ""}`;
    }
  });
}

function setAllPagesSort(next: AllPagesSort): void {
  allPagesViewConfig.sort = [next];
  persistAllPagesViewConfig(allPagesViewConfig);
  allPagesCurrentPage = 1;
  renderAllPagesView();
}

/* Delegación: la tabla no se reconstruye entera salvo las filas, pero las
   cabeceras viven en el HTML estático; se enlazan una sola vez. */
document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLElement>(".all-pages-sort-button");
  if (!button) return;
  const key = button.dataset.sortKey;
  if (key !== "title" && key !== "updated") return;
  setAllPagesSort(nextAllPagesSort(primaryAllPagesSort(), key));
});

document.addEventListener("keydown", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains("col-resizer")) return;
  const id = target.dataset.col;
  if (!isAllPagesColumnId(id)) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  enablePreciseAllPagesWidths();
  const delta = event.key === "ArrowRight" ? 20 : -20;
  allPagesColumnWidths[id] = Math.max(
    minAllPagesWidth(id),
    Math.min(1200, allPagesRenderedWidths[id] + delta)
  );
  applyAllPagesColumnWidths();
  persistAllPagesColumnWidths();
});

/* Arrastre de los asas de columna. Se usa captura de puntero para que el
   gesto siga funcionando aunque el cursor salga de la cabecera. */
document.addEventListener("pointerdown", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains("col-resizer")) return;
  const id = target.dataset.col;
  if (!isAllPagesColumnId(id)) return;
  event.preventDefault();
  enablePreciseAllPagesWidths();
  const startX = event.clientX;
  const startWidth = allPagesRenderedWidths[id];
  target.setPointerCapture(event.pointerId);
  target.classList.add("is-resizing");

  const onMove = (moveEvent: PointerEvent): void => {
    const delta = moveEvent.clientX - startX;
    allPagesColumnWidths[id] = Math.max(
      minAllPagesWidth(id),
      Math.min(1200, startWidth + delta)
    );
    applyAllPagesColumnWidths();
  };

  const finish = (): void => {
    target.classList.remove("is-resizing");
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", finish);
    target.removeEventListener("pointercancel", finish);
    persistAllPagesColumnWidths();
  };

  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", finish);
  target.addEventListener("pointercancel", finish);
});

/* La tabla se reajusta al cambiar el tamaño de la ventana para seguir
  ocupando todo el ancho visible, incluso con columnas redimensionadas. */
window.addEventListener("resize", () => {
  if (host.getView() !== "all-pages") return;
  applyAllPagesColumnWidths();
});

export function renderAllPagesView() {
  const tbody = document.getElementById("all-pages-tbody") as HTMLTableSectionElement;
  const countEl = document.getElementById("all-pages-count") as HTMLSpanElement;
  const paginationEl = document.getElementById("all-pages-pagination") as HTMLElement;
  const prevBtn = document.getElementById("all-pages-prev") as HTMLButtonElement;
  const nextBtn = document.getElementById("all-pages-next") as HTMLButtonElement;
  const pageInfoEl = document.getElementById("all-pages-page-info") as HTMLSpanElement;
  renderAllPagesPropertyControls();
  tbody.innerHTML = "";
  applyAllPagesColumnLayout();
  applyAllPagesColumnWidths();
  syncAllPagesSortHeaders();

  const allPages = host.getPages();
  const searchedPages = filterAllPages(allPages, allPagesSearchQuery, host.pageDisplayTitle);
  const visiblePages = applyAllPagesQuickFilters(
    searchedPages,
    allPagesViewConfig.quickFilters,
    host.flashcardPageCreatedMs
  );
  const propertyFilteredPages = applyAllPagesPropertyFilters(
    visiblePages,
    allPagesViewConfig.propertyFilters,
    allPagesViewConfig.propertyFilterLogic
  );
  allPagesFiltered = sortAllPagesMulti(
    propertyFilteredPages,
    allPagesViewConfig.sort,
    host.pageDisplayTitle,
    host.flashcardPageCreatedMs
  );

  // Compatibilidad con bóvedas/cachés antiguas sin `createdAtMs`: se pide la
  // fecha de creación al backend una sola vez y se repinta. Con el snapshot
  // nuevo de Rust esta llamada no se hace.
  const missingCreatedTimes = allPages.some(
    (page) => !page.journalDate && typeof page.createdAtMs !== "number"
  );
  if (missingCreatedTimes && host.getView() === "all-pages") {
    void host.fillFlashcardPagesCreatedTimes(allPages.map((page) => page.title)).then((changed) => {
      if (changed && host.getView() === "all-pages") renderAllPagesView();
    });
  }

  countEl.innerText = `${allPagesFiltered.length} páginas`;

  const totalPages = Math.max(1, Math.ceil(allPagesFiltered.length / ALL_PAGES_PER_PAGE));
  if (allPagesCurrentPage > totalPages) allPagesCurrentPage = totalPages;

  const start = (allPagesCurrentPage - 1) * ALL_PAGES_PER_PAGE;
  const end = start + ALL_PAGES_PER_PAGE;
  const pageSlice = allPagesFiltered.slice(start, end);

  // Show/hide pagination
  if (totalPages > 1) {
    paginationEl.hidden = false;
    prevBtn.disabled = allPagesCurrentPage === 1;
    nextBtn.disabled = allPagesCurrentPage === totalPages;
    pageInfoEl.textContent = `Página ${allPagesCurrentPage} de ${totalPages}`;
  } else {
    paginationEl.hidden = true;
  }

  if (pageSlice.length === 0) {
    const row = document.createElement("tr");
    const emptyCell = document.createElement("td");
    emptyCell.colSpan = Math.max(1, visibleAllPagesColumns().length + 1);
    emptyCell.className = "all-pages-empty";
    emptyCell.textContent = allPages.length === 0
      ? translate("Todavía no hay páginas en esta bóveda.")
      : allPagesViewConfig.quickFilters.length > 0
        || allPagesViewConfig.propertyFilters.length > 0
        ? translate("No hay páginas que coincidan con los filtros.")
        : translate("No hay notas cuyo título coincida con la búsqueda.");
    row.appendChild(emptyCell);
    tbody.appendChild(row);
  }

  pageSlice.forEach((p) => {
    const row = document.createElement("tr");

    const nameCell = document.createElement("td");
    const linkCell = document.createElement("div");
    linkCell.className = "page-link-cell";
    linkCell.dataset.title = p.title;

    // Icono SVG según tipo de nota, en color accent (mismo helper que el
    // panel de referencias y el tablero Kanban).
    const iconWrap = createPageIcon(Boolean(p.isJournal));

    const title = document.createElement("span");
    const displayTitle = host.pageDisplayTitle(p);
    title.textContent = displayTitle;
    title.title = displayTitle;
    linkCell.append(iconWrap, title);
    nameCell.appendChild(linkCell);

    const updatedCell = document.createElement("td");
    updatedCell.style.color = "var(--ls-text-muted)";
    updatedCell.style.fontSize = host.scaledFontSize(13);
    updatedCell.textContent = formatPageDate(pageUpdatedMs(p), currentLanguage());

    const actionsCell = document.createElement("td");
    actionsCell.className = "all-pages-actions";

    const deleteButton = document.createElement("button");
    deleteButton.className = "btn-table-delete";
    deleteButton.type = "button";
    deleteButton.dataset.id = p.id;
    deleteButton.title = translate("Eliminar página");
    deleteButton.setAttribute("aria-label", translate("Eliminar página"));
    deleteButton.textContent = "🗑️";
    actionsCell.appendChild(deleteButton);

    const cells: Partial<Record<AllPagesColumnId, HTMLTableCellElement>> = {
      title: nameCell,
      updated: updatedCell,
      actions: actionsCell,
    };
    allPagesViewConfig.propertyColumns.forEach((key) => {
      cells[allPagesPropertyColumnId(key)] = createAllPagesPropertyCell(p, key);
    });
    visibleAllPagesColumns().forEach((id) => {
      const cell = cells[id];
      if (cell) row.appendChild(cell);
    });
    const addColumnCell = document.createElement("td");
    addColumnCell.dataset.col = "add-column";
    addColumnCell.className = "all-pages-add-column-cell";
    row.appendChild(addColumnCell);

    row.querySelector(".page-link-cell")?.addEventListener("click", () => {
      host.loadPage(p.title);
    });

    row.addEventListener("contextmenu", (e: MouseEvent) => {
      e.preventDefault();
      // El listener global de `contextmenu` en document cierra todos los
      // menús; sin stopPropagation se cerraría el menú recién abierto aquí.
      // El resto de vistas (sidebar, bullets, tablas) ya lo hacen así.
      e.stopPropagation();
      host.showSidebarContextMenu(e.clientX, e.clientY, p.id, p.title);
    });

    row.querySelector(".btn-table-delete")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const confirmed = await host.confirmAction(`¿Eliminar la página "${p.title}" permanentemente?`, "Eliminar");
      if (confirmed) {
        host.deletePage(p.id);
        // Mantener sincronizado el selector de notas de Flashcards.
        host.renderFlashcardPagesFilter(true);
        renderAllPagesView();
        host.renderSidebar();
        if (p.id === host.getPage().id) {
          const remaining = host.getPages();
          host.loadPage(remaining[0]?.title || "Bienvenido");
        }
        host.notify(`Página "${p.title}" eliminada`);
      }
    });

    tbody.appendChild(row);
  });
}
